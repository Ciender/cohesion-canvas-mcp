import { jsonText, sleep } from "./shared.mjs";

export const automationUiMethods = {
  async runSteps({ steps }) {
    const results = [];
    for (const [index, step] of steps.entries()) {
      let result;
      switch (step.action) {
        case "click":
          result = await this.clickByNames([step.name]);
          break;
        case "fill":
          result = await this.setField({ label: step.label, control: step.control, value: step.value });
          break;
        case "select":
          result = await this.selectOption({ label: step.label, control: step.control, option: step.option, exact: false });
          break;
        case "press":
          await (await this.ensurePage()).keyboard.press(step.key);
          result = { key: step.key };
          break;
        case "wait":
          await sleep(step.ms ?? 250);
          result = { waitedMs: step.ms ?? 250 };
          break;
        case "activity":
          result = await this.switchActivity({ activity: step.name });
          break;
        case "component":
          result = await this.selectComponent({ name: step.name });
          break;
        case "viewport_click":
          result = await this.viewportClick({ x: step.x, y: step.y });
          break;
        default:
          throw new Error(`Unsupported step ${index}: ${jsonText(step)}`);
      }
      results.push({ index, action: step.action, result });
    }
    return { count: results.length, results };
  }
};
