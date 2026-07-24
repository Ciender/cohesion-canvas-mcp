import { stat } from "node:fs/promises";
import path from "node:path";
import { pathExists, psLiteral, sleep } from "./shared.mjs";

async function fileState(filePath) {
  try {
    const item = await stat(filePath);
    return { size: item.size, mtimeMs: item.mtimeMs };
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

async function waitForStableFile(filePath, previous, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  let stableObservations = 0;
  while (Date.now() < deadline) {
    const current = await fileState(filePath);
    const changed = current && (
      !previous
      || current.size !== previous.size
      || current.mtimeMs !== previous.mtimeMs
    );
    if (changed && current.size > 0) {
      const unchanged = last
        && current.size === last.size
        && current.mtimeMs === last.mtimeMs;
      stableObservations = unchanged ? stableObservations + 1 : 1;
      if (stableObservations >= 3) return current;
      last = current;
    }
    await sleep(250);
  }
  throw new Error(`CANVAS did not produce a stable output file within ${timeoutMs} ms: ${filePath}`);
}

export const projectUiMethods = {
  async hasUnsavedMarker() {
    const page = await this.ensurePage();
    const text = await page.locator("body").innerText().catch(() => "");
    return /\.can\*/i.test(text);
  },

  async openMainMenu() {
    const page = await this.ensurePage();
    const alreadyOpen = await this.firstVisible(
      [page.getByRole("menuitem", { name: "Project Home", exact: true })],
      250,
    );
    if (alreadyOpen) return { clicked: null, alreadyOpen: true };
    const button = await this.firstVisible(
      [page.locator("button:has(.icon-gutter-triple):not([disabled])")],
      700,
    );
    if (button) {
      await button.click();
      return { clicked: "Main Menu", selector: ".icon-gutter-triple" };
    }
    return this.clickByNames(["Main Menu", "Menu", "File"]);
  },

  async menuCommand(names) {
    await this.openMainMenu();
    return this.clickByNames(names);
  },

  async completeNativeFileDialog(filePath, action = "Open", timeoutMs = 20_000) {
    if (!path.isAbsolute(filePath)) throw new Error(`Native dialog path must be absolute: ${filePath}`);
    const nativeFilePath = path.win32.normalize(filePath);
    const processes = await this.getProcesses();
    const main = processes.find((item) => item.Name === "CANVAS.exe" && !String(item.CommandLine ?? "").includes("--type="));
    if (!main) throw new Error("CANVAS main process was not found for native file-dialog automation.");
    const script = String.raw`
$ErrorActionPreference = 'Stop'
$filePath = ${psLiteral(nativeFilePath)}
$action = ${psLiteral(action)}
$canvasProcessId = ${Number(main.ProcessId)}
$deadline = [DateTime]::UtcNow.AddMilliseconds(${Number(timeoutMs)})
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class CanvasNativeDialog {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr hDlg, int controlId);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr hWnd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr childAfter, string className, string windowTitle);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hWnd, uint message, IntPtr wParam, string lParam);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint message, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
'@

function Find-CanvasDialogChild {
  param([IntPtr]$Parent, [string]$ClassName, [int]$ControlId)
  $matches = [System.Collections.Generic.List[IntPtr]]::new()
  $callback = [CanvasNativeDialog+EnumWindowsProc]{
    param([IntPtr]$childHandle, [IntPtr]$callbackData)
    $childClass = [Text.StringBuilder]::new(256)
    [void][CanvasNativeDialog]::GetClassName($childHandle, $childClass, $childClass.Capacity)
    if ($childClass.ToString() -eq $ClassName -and [CanvasNativeDialog]::GetDlgCtrlID($childHandle) -eq $ControlId) {
      $matches.Add($childHandle)
    }
    return $true
  }
  [void][CanvasNativeDialog]::EnumChildWindows($Parent, $callback, [IntPtr]::Zero)
  if ($matches.Count -gt 0) { return $matches[0] }
  return [IntPtr]::Zero
}

function Find-CanvasFileDialog {
  $matches = [System.Collections.Generic.List[IntPtr]]::new()
  $callback = [CanvasNativeDialog+EnumWindowsProc]{
    param([IntPtr]$windowHandle, [IntPtr]$callbackData)
    [uint32]$ownerProcessId = 0
    [void][CanvasNativeDialog]::GetWindowThreadProcessId($windowHandle, [ref]$ownerProcessId)
    if ($ownerProcessId -eq $canvasProcessId -and [CanvasNativeDialog]::IsWindowVisible($windowHandle)) {
      $className = [Text.StringBuilder]::new(256)
      [void][CanvasNativeDialog]::GetClassName($windowHandle, $className, $className.Capacity)
      if ($className.ToString() -eq '#32770') { $matches.Add($windowHandle) }
    }
    return $true
  }
  [void][CanvasNativeDialog]::EnumWindows($callback, [IntPtr]::Zero)
  if ($matches.Count -gt 0) { return $matches[0] }
  return [IntPtr]::Zero
}

$dialog = [IntPtr]::Zero
while ([DateTime]::UtcNow -lt $deadline -and $dialog -eq [IntPtr]::Zero) {
  $dialog = Find-CanvasFileDialog
  if ($dialog -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 100 }
}
if ($dialog -eq [IntPtr]::Zero) { throw 'Timed out waiting for the CANVAS native file dialog.' }

$fileNameComboEx = [CanvasNativeDialog]::GetDlgItem($dialog, 1148)
$combo = [CanvasNativeDialog]::FindWindowEx($fileNameComboEx, [IntPtr]::Zero, 'ComboBox', $null)
$fileEdit = [CanvasNativeDialog]::FindWindowEx($combo, [IntPtr]::Zero, 'Edit', $null)
if ($fileEdit -eq [IntPtr]::Zero) { $fileEdit = $fileNameComboEx }
if ($fileEdit -eq [IntPtr]::Zero) { $fileEdit = Find-CanvasDialogChild $dialog 'Edit' 1001 }
$submit = [CanvasNativeDialog]::GetDlgItem($dialog, 1)
if ($submit -eq [IntPtr]::Zero) { $submit = Find-CanvasDialogChild $dialog 'Button' 1 }
if ($fileEdit -eq [IntPtr]::Zero) { throw 'File-name control ID 1148 was not found in the native dialog.' }
if ($submit -eq [IntPtr]::Zero) { throw "Submit control ID 1 was not found in the native $action dialog." }

$title = [Text.StringBuilder]::new(512)
[void][CanvasNativeDialog]::GetWindowText($dialog, $title, $title.Capacity)
[void][CanvasNativeDialog]::SetForegroundWindow($dialog)
[void][CanvasNativeDialog]::SendMessage($fileEdit, 0x000C, [IntPtr]::Zero, $filePath)
Start-Sleep -Milliseconds 150
[void][CanvasNativeDialog]::SendMessage($submit, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
$closeDeadline = [DateTime]::UtcNow.AddSeconds(5)
while ([DateTime]::UtcNow -lt $closeDeadline -and [CanvasNativeDialog]::IsWindowVisible($dialog)) {
  Start-Sleep -Milliseconds 100
}
if ([CanvasNativeDialog]::IsWindowVisible($dialog)) {
  throw "The native $action dialog did not close after submitting the file path."
}

[PSCustomObject]@{
  dialog = $title.ToString()
  handle = $dialog.ToInt64()
  action = $action
  path = $filePath
} | ConvertTo-Json -Compress
`;
    const output = await this.runPowerShell(script, timeoutMs + 5000);
    return output ? JSON.parse(output) : { action, path: nativeFilePath };
  },

  async newProject({ confirm_discard_unsaved = false } = {}) {
    const page = await this.ensurePage();
    const bodyText = await page.locator("body").innerText().catch(() => "");
    if (!/PROJECT HOME[\s\S]*\bOPEN\b[\s\S]*\bCREATE\b/i.test(bodyText)) {
      await this.menuCommand(["Project Home"]);
      const discard = await this.firstVisible(
        [page.getByRole("button", { name: "No", exact: true })],
        1800,
      );
      if (discard) {
        if (!confirm_discard_unsaved) {
          const cancel = page.getByRole("button", { name: "Cancel", exact: true });
          if (await cancel.count() === 1) await cancel.click();
          throw new Error("The current project has unsaved changes. Set confirm_discard_unsaved=true to discard them.");
        }
        await discard.click();
        await discard.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
      }
    }
    const projectHome = await this.firstVisible(
      [page.getByText("PROJECT HOME", { exact: true })],
      5000,
    );
    if (!projectHome) throw new Error("CANVAS did not return to Project Home.");
    return this.inspectUi({ limit: 80 });
  },

  async openProject({ path: projectPath, confirm_discard_unsaved = false }) {
    if (!path.isAbsolute(projectPath)) throw new Error(`Project path must be absolute: ${projectPath}`);
    if (!(await pathExists(projectPath))) throw new Error(`Project file not found: ${projectPath}`);
    if ((await this.hasUnsavedMarker()) && !confirm_discard_unsaved) {
      throw new Error("The current project appears unsaved. Save it or set confirm_discard_unsaved=true.");
    }
    const page = await this.ensurePage();
    let projectHome = await this.firstVisible(
      [page.getByText("PROJECT HOME", { exact: true })],
      600,
    );
    let navigation = null;
    if (!projectHome) {
      navigation = await this.menuCommand(["Project Home"]);
      projectHome = await this.firstVisible(
        [page.getByText("PROJECT HOME", { exact: true })],
        5000,
      );
      if (!projectHome) throw new Error("CANVAS did not open Project Home.");
    }

    let browseButton = await this.firstVisible(
      [page.getByRole("button", { name: "Browse", exact: true })],
      1200,
    );
    if (!browseButton) {
      const openTab = await this.firstVisible(
        [page.getByRole("button", { name: "OPEN", exact: true })],
        1200,
      );
      if (openTab) await openTab.click();
      browseButton = await this.firstVisible(
        [page.getByRole("button", { name: "Browse", exact: true })],
        2500,
      );
    }
    if (!browseButton) throw new Error("CANVAS Project Home Browse button was not found.");
    await browseButton.click();
    const command = { navigation, clicked: "Browse", location: "Project Home" };
    const dialog = await this.completeNativeFileDialog(projectPath, "Open");
    if (confirm_discard_unsaved) await this.optionalClick(["No", "Discard", "Don't Save"]);
    const expectedName = path.basename(projectPath);
    await page.waitForFunction(
      (name) => (document.body?.innerText ?? "").includes(name),
      expectedName,
      { timeout: 15_000 },
    );
    return { command, dialog, ui: await this.inspectUi({ limit: 80 }) };
  },

  async saveProject({ path: projectPath } = {}) {
    if (projectPath) return this.saveProjectAs({ path: projectPath });
    const page = await this.ensurePage();
    await page.keyboard.press("Control+S");
    await sleep(350);
    return { saved: true, path: null };
  },

  async saveProjectAs({ path: projectPath }) {
    if (!path.isAbsolute(projectPath)) throw new Error(`Project path must be absolute: ${projectPath}`);
    const previous = await fileState(projectPath);
    await this.menuCommand(["Save As", "Save Project As"]);
    const dialog = await this.completeNativeFileDialog(projectPath, "Save");
    const output = await waitForStableFile(projectPath, previous);
    return { saved: true, path: projectPath, dialog, output };
  },

  async exportFile({ kind, path: outputPath, options = {} }) {
    if (!path.isAbsolute(outputPath)) throw new Error(`Export path must be absolute: ${outputPath}`);
    await this.openMainMenu();
    await this.optionalClick(["Export"]);
    await this.clickByNames([kind]);
    const configured = await this.configureFields(options);
    await this.optionalClick(["Export", "Continue", "OK"]);
    const dialog = await this.completeNativeFileDialog(outputPath, "Save", 30_000);
    return { kind, path: outputPath, configured, dialog };
  }
};
