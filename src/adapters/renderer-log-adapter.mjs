export class RendererLogAdapter {
  constructor(session, capacity = 500) {
    this.session = session;
    this.capacity = capacity;
    this.entries = [];
    this.page = null;
  }

  push(entry) {
    this.entries.push({ timestamp: new Date().toISOString(), ...entry });
    if (this.entries.length > this.capacity) {
      this.entries.splice(0, this.entries.length - this.capacity);
    }
  }

  async attach() {
    const page = await this.session.ensurePage();
    if (this.page === page) return { attached: true, buffered: this.entries.length };
    this.page = page;
    page.on("console", (message) => {
      this.push({ source: "console", level: message.type(), text: message.text() });
    });
    page.on("pageerror", (error) => {
      this.push({ source: "pageerror", level: "error", text: String(error?.message ?? error) });
    });
    page.on("close", () => {
      if (this.page === page) this.page = null;
    });
    return { attached: true, buffered: this.entries.length };
  }

  async get({ limit = 100, level, clear = false } = {}) {
    await this.attach();
    const filtered = level
      ? this.entries.filter((entry) => entry.level.toLowerCase() === String(level).toLowerCase())
      : this.entries;
    const entries = filtered.slice(-Math.max(1, Math.floor(limit)));
    if (clear) this.entries = [];
    return { attached: true, count: entries.length, entries, cleared: Boolean(clear) };
  }
}
