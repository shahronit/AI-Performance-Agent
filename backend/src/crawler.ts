import { Builder, By } from "selenium-webdriver";
import chrome from "selenium-webdriver/chrome";

import type { FlowDefinition } from "./types";

function normalizeUrl(baseOrigin: string, href: string | null): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, baseOrigin);
    // Only keep same-origin URLs and HTTP(S)
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.origin !== baseOrigin) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function discoverFlows(
  baseUrl: string,
  _journeyDescription: string
): Promise<FlowDefinition[]> {
  // NOTE: This requires Chrome/Chromium and chromedriver installed on your machine.
  // Run headless in the backend only; no browser UI is shown.
  const options = new chrome.Options().addArguments("--headless");
  const driver = await new Builder()
    .forBrowser("chrome")
    .setChromeOptions(options as import("selenium-webdriver/chrome").Options)
    .build();

  try {
    await driver.get(baseUrl);

    const currentUrl = await driver.getCurrentUrl();
    const origin = new URL(currentUrl).origin;

    const flows: FlowDefinition[] = [
      { label: "Base URL", url: currentUrl, method: "GET" }
    ];

    const anchors = await driver.findElements(By.css("a[href]"));

    const seen = new Set<string>([currentUrl]);

    for (const a of anchors.slice(0, 20)) {
      const href = await a.getAttribute("href");
      const normalized = normalizeUrl(origin, href);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        flows.push({
          label: normalized.replace(origin, "") || "/",
          url: normalized,
          method: "GET"
        });
      }
    }

    return flows;
  } catch {
    // On any failure just fall back to a single base URL flow.
    return [{ label: "Base URL", url: baseUrl, method: "GET" }];
  } finally {
    await driver.quit().catch(() => undefined);
  }
}

