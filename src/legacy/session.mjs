import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { attrValue, normalizeArray, pathExists, psLiteral, sleep } from "./shared.mjs";

const execFileAsync = promisify(execFile);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_CANVAS_EXE = "C:\\Program Files\\CANVAS\\CANVAS.exe";
const DEFAULT_DEBUG_HOST = "127.0.0.1";
const DEFAULT_DEBUG_PORT = 9223;
const DEFAULT_TIMEOUT = 15_000;

export class CanvasUiSession {
  constructor(options = {}) {
    this.canvasExe = options.canvasExe ?? process.env.CANVAS_EXE ?? DEFAULT_CANVAS_EXE;
    this.debugHost = options.debugHost ?? process.env.CANVAS_DEBUG_HOST ?? DEFAULT_DEBUG_HOST;
    this.debugPort = Number(options.debugPort ?? process.env.CANVAS_DEBUG_PORT ?? DEFAULT_DEBUG_PORT);
    this.browser = null;
    this.page = null;
    this.artifactDir = path.resolve(moduleDir, "..", "..", "artifacts");
  }

  get endpoint() {
    return `http://${this.debugHost}:${this.debugPort}`;
  }

  get powershellExe() {
    const pwsh = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
    return existsSync(pwsh) ? pwsh : "powershell.exe";
  }

  async runPowerShell(script, timeout = 30_000) {
    const utf8Script = String.raw`
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Text.UTF8Encoding]::new($false)
${script}
`;
    const { stdout, stderr } = await execFileAsync(
      this.powershellExe,
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", utf8Script],
      { windowsHide: true, timeout, maxBuffer: 10 * 1024 * 1024, encoding: "utf8" },
    );
    if (stderr?.trim()) process.stderr.write(`[canvas-mcp powershell] ${stderr.trim()}\n`);
    return stdout.trim();
  }

  async getProcesses() {
    const output = await this.runPowerShell(String.raw`
$items = Get-CimInstance Win32_Process | Where-Object {
  $_.Name -eq 'CANVAS.exe' -or $_.Name -eq 'MACERunner.exe'
} | Select-Object ProcessId, ParentProcessId, Name, ExecutablePath, CommandLine
@($items) | ConvertTo-Json -Compress -Depth 4
`);
    if (!output) return [];
    const parsed = JSON.parse(output);
    return normalizeArray(parsed);
  }

  async getCdpStatus() {
    try {
      const response = await fetch(`${this.endpoint}/json/version`, {
        signal: AbortSignal.timeout(1500),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const version = await response.json();
      return { available: true, endpoint: this.endpoint, version };
    } catch (error) {
      return { available: false, endpoint: this.endpoint, error: String(error?.message ?? error) };
    }
  }

  async status() {
    const processes = await this.getProcesses();
    const cdp = await this.getCdpStatus();
    const canvas = processes.filter((item) => item.Name === "CANVAS.exe");
    const mace = processes
      .filter((item) => item.Name === "MACERunner.exe")
      .map((item) => ({
        ...item,
        port: Number(/(?:^|\s)-p\s+(\d+)/i.exec(item.CommandLine ?? "")?.[1] ?? 0) || null,
      }));
    const main = canvas.find((item) => !String(item.CommandLine ?? "").includes("--type=")) ?? null;
    return {
      canvasInstalled: await pathExists(this.canvasExe),
      canvasExe: this.canvasExe,
      running: Boolean(main),
      controlled: cdp.available,
      restartRequired: Boolean(main && !cdp.available),
      mainProcess: main,
      canvasProcesses: canvas,
      maceProcesses: mace,
      cdp,
      connected: Boolean(this.page && !this.page.isClosed()),
    };
  }

  async waitForCdp(timeoutMs = 30_000) {
    const deadline = Date.now() + timeoutMs;
    let last;
    while (Date.now() < deadline) {
      last = await this.getCdpStatus();
      if (last.available) return last;
      await sleep(250);
    }
    throw new Error(`CANVAS CDP did not become available at ${this.endpoint}: ${last?.error ?? "timeout"}`);
  }

  async launchControlled({ timeout_ms = 45_000 } = {}) {
    const current = await this.status();
    if (current.running && !current.controlled) {
      return {
        ok: false,
        restartRequired: true,
        message: "CANVAS is already running without the local debugging port. Save and close it normally, then call canvas_launch_controlled again.",
        status: current,
      };
    }
    if (current.controlled) {
      const connection = await this.connect({ timeout_ms });
      return { ok: true, launched: false, connection };
    }
    if (!(await pathExists(this.canvasExe))) throw new Error(`CANVAS executable not found: ${this.canvasExe}`);

    const child = spawn(
      this.canvasExe,
      [
        "--enable-dev-tools",
        `--remote-debugging-address=${this.debugHost}`,
        `--remote-debugging-port=${this.debugPort}`,
      ],
      { detached: true, stdio: "ignore", windowsHide: false },
    );
    child.unref();
    await this.waitForCdp(timeout_ms);
    const connection = await this.connect({ timeout_ms });
    return { ok: true, launched: true, pid: child.pid, connection };
  }

  async connect({ timeout_ms = 30_000 } = {}) {
    if (this.page && !this.page.isClosed()) return this.connectionSummary();
    await this.waitForCdp(timeout_ms);
    this.browser = await chromium.connectOverCDP(this.endpoint, { timeout: timeout_ms });
    const pages = this.browser.contexts().flatMap((context) => context.pages());
    if (pages.length === 0) throw new Error("Connected to CANVAS CDP, but no renderer page was exposed.");
    const scored = [];
    for (const candidate of pages) {
      let title = "";
      try {
        title = await candidate.title();
      } catch {}
      const score = /canvas/i.test(title) ? 4 : 0 + (/index\.html/i.test(candidate.url()) ? 2 : 0);
      scored.push({ candidate, title, score });
    }
    scored.sort((left, right) => right.score - left.score);
    this.page = scored[0].candidate;
    this.page.setDefaultTimeout(DEFAULT_TIMEOUT);
    this.page.on("close", () => {
      this.page = null;
    });
    return this.connectionSummary();
  }

  async connectionSummary() {
    if (!this.page || this.page.isClosed()) return { connected: false, endpoint: this.endpoint };
    return {
      connected: true,
      endpoint: this.endpoint,
      title: await this.page.title().catch(() => ""),
      url: this.page.url(),
      viewport: this.page.viewportSize(),
    };
  }

  async ensurePage() {
    if (!this.page || this.page.isClosed()) await this.connect();
    return this.page;
  }

  async firstVisible(locators, timeout = 1200) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      for (const locator of locators) {
        try {
          const count = Math.min(await locator.count(), 8);
          for (let index = 0; index < count; index += 1) {
            const item = locator.nth(index);
            if (await item.isVisible()) return item;
          }
        } catch {}
      }
      await sleep(80);
    }
    return null;
  }

  namedLocators(page, name, exact = true) {
    const safe = attrValue(name);
    return [
      page.getByRole("button", { name, exact }),
      page.getByRole("menuitem", { name, exact }),
      page.getByRole("tab", { name, exact }),
      page.getByRole("option", { name, exact }),
      page.getByRole("treeitem", { name, exact }),
      page.getByLabel(name, { exact }),
      page.locator(`[aria-label="${safe}"]`),
      page.locator(`[title="${safe}"]`),
      page.locator(`[data-testid="${safe}"]`),
      page.getByText(name, { exact }),
    ];
  }

  async clickByNames(names, options = {}) {
    const page = await this.ensurePage();
    const timeout = options.timeout_ms ?? DEFAULT_TIMEOUT;
    const exact = options.exact ?? true;
    for (const name of normalizeArray(names)) {
      let target = await this.firstVisible(this.namedLocators(page, name, exact), Math.min(timeout, 2500));
      if (!target && exact) target = await this.firstVisible(this.namedLocators(page, name, false), Math.min(timeout, 1600));
      if (!target) continue;
      await target.scrollIntoViewIfNeeded().catch(() => {});
      await target.click({ timeout });
      return { clicked: name, text: (await target.innerText().catch(() => "")).trim() };
    }
    throw new Error(`No visible CANVAS control matched: ${normalizeArray(names).join(" | ")}`);
  }

  async optionalClick(names, options = {}) {
    try {
      return await this.clickByNames(names, { timeout_ms: 1800, ...options });
    } catch {
      return null;
    }
  }

  async locateField({ label, control }) {
    const page = await this.ensurePage();
    const locators = [];
    if (control) {
      const safe = attrValue(control);
      locators.push(
        page.locator(`[formcontrolname="${safe}"] input`),
        page.locator(`input[formcontrolname="${safe}"]`),
        page.locator(`textarea[formcontrolname="${safe}"]`),
        page.locator(`select[formcontrolname="${safe}"]`),
        page.locator(`[formcontrolname="${safe}"]`),
      );
    }
    if (label) {
      const safe = attrValue(label);
      locators.push(
        page.getByLabel(label, { exact: true }),
        page.getByLabel(label, { exact: false }),
        page.locator(`input[aria-label="${safe}"]`),
        page.locator(`input[name="${safe}"]`),
        page.locator(`#${safe}`),
      );
      const labelNode = await this.firstVisible(
        [page.locator("label").filter({ hasText: label }), page.getByText(label, { exact: true })],
        900,
      );
      if (labelNode) {
        const forId = await labelNode.getAttribute("for").catch(() => null);
        if (forId) {
          const owner = page.locator(`#${attrValue(forId)}`);
          locators.unshift(
            owner.locator("input"),
            owner.locator("textarea"),
            owner.locator("select"),
            owner,
          );
        }
        locators.push(
          labelNode.locator("xpath=following::input[1]"),
          labelNode.locator("xpath=following::textarea[1]"),
          labelNode.locator("xpath=..//input"),
          labelNode.locator("xpath=..//textarea"),
          labelNode.locator("xpath=..//*[@role='combobox']"),
        );
      }
    }
    return this.firstVisible(locators, 2500);
  }

  async setField({ label, control, value, type = "auto" }) {
    let target = await this.locateField({ label, control });
    if (!target) throw new Error(`Field not found: ${label ?? control ?? "unnamed"}`);
    let tagName = await target.evaluate((element) => element.tagName.toLowerCase()).catch(() => "");
    if (!["input", "textarea", "select"].includes(tagName)) {
      const inner = await this.firstVisible(
        [target.locator("input"), target.locator("textarea"), target.locator("select")],
        600,
      );
      if (inner) {
        target = inner;
        tagName = await target.evaluate((element) => element.tagName.toLowerCase()).catch(() => "");
      }
    }
    const inputType = await target.getAttribute("type").catch(() => null);
    const role = await target.getAttribute("role").catch(() => null);
    const checkbox = type === "checkbox" || inputType === "checkbox" || role === "checkbox";
    if (checkbox) {
      const desired = Boolean(value);
      let checked = false;
      try {
        checked = await target.isChecked();
      } catch {
        checked = (await target.getAttribute("aria-checked")) === "true";
      }
      if (checked !== desired) await target.click();
      return { field: label ?? control, value: desired, changed: checked !== desired };
    }
    if (tagName === "select") {
      await target.selectOption({ label: String(value) });
    } else {
      await target.click().catch(() => {});
      await target.fill(String(value));
      await target.press("Tab").catch(() => {});
    }
    return { field: label ?? control, value };
  }

  async locateDropdown({ label, control }) {
    const page = await this.ensurePage();
    const locators = [];
    if (control) {
      const safe = attrValue(control);
      locators.push(
        page.locator(`select[formcontrolname="${safe}"]`),
        page.locator(`[formcontrolname="${safe}"][role="combobox"]`),
        page.locator(`[formcontrolname="${safe}"] .p-select`),
        page.locator(`[formcontrolname="${safe}"] .p-dropdown`),
        page.locator(`[formcontrolname="${safe}"]`),
      );
    }
    if (label) {
      locators.push(page.getByRole("combobox", { name: label, exact: false }), page.getByLabel(label, { exact: false }));
      const labelNode = await this.firstVisible(
        [page.locator("label").filter({ hasText: label }), page.getByText(label, { exact: true })],
        900,
      );
      if (labelNode) {
        const forId = await labelNode.getAttribute("for").catch(() => null);
        if (forId) locators.unshift(page.locator(`#${attrValue(forId)}`));
        locators.push(
          labelNode.locator("xpath=following::*[@role='combobox'][1]"),
          labelNode.locator("xpath=following::p-select[1]"),
          labelNode.locator("xpath=following::p-dropdown[1]"),
          labelNode.locator("xpath=..//*[@role='combobox']"),
          labelNode.locator("xpath=../p-select"),
          labelNode.locator("xpath=../p-dropdown"),
        );
      }
    }
    return this.firstVisible(locators, 2500);
  }

  async selectOption({ label, control, option, exact = true }) {
    const page = await this.ensurePage();
    const dropdown = await this.locateDropdown({ label, control });
    if (!dropdown) throw new Error(`Dropdown not found: ${label ?? control ?? "unnamed"}`);
    const tagName = await dropdown.evaluate((element) => element.tagName.toLowerCase()).catch(() => "");
    if (tagName === "select") {
      await dropdown.selectOption({ label: option });
      return { field: label ?? control, option };
    }
    await dropdown.click();
    const selected = await this.firstVisible(
      [
        page.getByRole("option", { name: option, exact }),
        page.locator("li[role='option']").filter({ hasText: option }),
        page.locator(".p-select-option,.p-dropdown-item").filter({ hasText: option }),
        page.getByText(option, { exact }),
      ],
      3500,
    );
    if (!selected) throw new Error(`Option '${option}' was not visible for ${label ?? control}`);
    await selected.click();
    await selected.waitFor({ state: "hidden", timeout: 1200 }).catch(() => {});
    const openPanels = page.locator(
      ".p-select-overlay:visible,.p-dropdown-panel:visible,.p-multiselect-overlay:visible,[role='listbox']:visible",
    );
    if (await openPanels.count()) {
      await page.keyboard.press("Escape");
      await openPanels.first().waitFor({ state: "hidden", timeout: 1200 }).catch(() => {});
    }
    return { field: label ?? control, option };
  }

  async setFirstField(labels, value, options = {}) {
    let lastError;
    for (const label of labels) {
      try {
        return await this.setField({ label, value, ...options });
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  async selectFirstOption(labels, option, options = {}) {
    let lastError;
    for (const label of labels) {
      try {
        return await this.selectOption({ label, option, ...options });
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  async configureFields(fields = {}) {
    const applied = [];
    const failed = [];
    for (const [label, raw] of Object.entries(fields)) {
      const descriptor = raw && typeof raw === "object" && !Array.isArray(raw) && Object.hasOwn(raw, "value")
        ? raw
        : { value: raw };
      try {
        if (descriptor.type === "select") {
          applied.push(await this.selectOption({ label, control: descriptor.control, option: String(descriptor.value), exact: descriptor.exact ?? true }));
        } else {
          applied.push(await this.setField({ label, control: descriptor.control, value: descriptor.value, type: descriptor.type ?? "auto" }));
        }
      } catch (firstError) {
        if (typeof descriptor.value === "string" && descriptor.type !== "text") {
          try {
            applied.push(await this.selectOption({ label, control: descriptor.control, option: descriptor.value, exact: descriptor.exact ?? true }));
            continue;
          } catch {}
        }
        failed.push({ field: label, error: String(firstError?.message ?? firstError) });
      }
    }
    return { applied, failed };
  }

  async inspectUi({ limit = 200 } = {}) {
    const page = await this.ensurePage();
    return page.evaluate((maxItems) => {
      const visible = (element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0;
      };
      const bodyText = (document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n").slice(0, 40_000);
      const selector = "button,input,select,textarea,[role='button'],[role='menuitem'],[role='tab'],[role='treeitem'],[role='combobox'],[aria-label],[title]";
      const interactive = Array.from(document.querySelectorAll(selector))
        .filter(visible)
        .slice(0, maxItems)
        .map((element) => ({
          tag: element.tagName.toLowerCase(),
          role: element.getAttribute("role"),
          text: (element.innerText || element.value || "").trim().slice(0, 240),
          ariaLabel: element.getAttribute("aria-label"),
          title: element.getAttribute("title"),
          testId: element.getAttribute("data-testid"),
          formControlName: element.getAttribute("formcontrolname"),
          disabled: element.matches(":disabled") || element.getAttribute("aria-disabled") === "true",
        }));
      return { title: document.title, url: location.href, bodyText, interactive };
    }, Math.floor(limit));
  }

  async screenshot({ path: outputPath, full_page = false } = {}) {
    await this.ensurePage();
    await mkdir(this.artifactDir, { recursive: true });
    const filePath = outputPath
      ? path.resolve(outputPath)
      : path.join(this.artifactDir, `canvas-${new Date().toISOString().replaceAll(":", "-")}.png`);
    await mkdir(path.dirname(filePath), { recursive: true });
    const processes = await this.getProcesses();
    const main = processes.find((item) => item.Name === "CANVAS.exe" && !String(item.CommandLine ?? "").includes("--type="));
    if (!main) throw new Error("CANVAS main process was not found for window capture.");
    await this.runPowerShell(String.raw`
$ErrorActionPreference = 'Stop'
$filePath = ${psLiteral(path.win32.normalize(filePath))}
$canvasProcessId = ${Number(main.ProcessId)}
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CanvasWindowCapture {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int command);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
'@
$process = Get-Process -Id $canvasProcessId -ErrorAction Stop
$windowHandle = [IntPtr]$process.MainWindowHandle
if ($windowHandle -eq [IntPtr]::Zero -or -not [CanvasWindowCapture]::IsWindowVisible($windowHandle)) {
  throw 'The CANVAS main window is not visible.'
}
if ([CanvasWindowCapture]::IsIconic($windowHandle)) {
  [void][CanvasWindowCapture]::ShowWindow($windowHandle, 9)
  Start-Sleep -Milliseconds 350
}
$rect = [CanvasWindowCapture+RECT]::new()
if (-not [CanvasWindowCapture]::GetWindowRect($windowHandle, [ref]$rect)) {
  throw 'Could not read the CANVAS window bounds.'
}
$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top
if ($width -le 0 -or $height -le 0) { throw "Invalid CANVAS window bounds: $($width)x$($height)" }
[void][CanvasWindowCapture]::SetForegroundWindow($windowHandle)
Start-Sleep -Milliseconds 200
$bitmap = [Drawing.Bitmap]::new($width, $height, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [Drawing.Graphics]::FromImage($bitmap)
try {
  $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size, [Drawing.CopyPixelOperation]::SourceCopy)
  $bitmap.Save($filePath, [Drawing.Imaging.ImageFormat]::Png)
} finally {
  $graphics.Dispose()
  $bitmap.Dispose()
}
`);
    const data = await readFile(filePath);
    return {
      path: filePath,
      data: data.toString("base64"),
      mimeType: "image/png",
      captureMode: "native-window",
      fullPageRequested: Boolean(full_page),
    };
  }
}
