import fs from 'fs';
import { logger } from '../../config/logger.js';

let _puppeteer = null;

async function loadPuppeteer() {
  if (!_puppeteer) {
    try {
      const mod = await import('puppeteer');
      _puppeteer = mod.default || mod;
    } catch (err) {
      logger.warn(`[BrowserManager] Puppeteer load error: ${err.message}`);
      return null;
    }
  }
  return _puppeteer;
}

class BrowserManager {
  constructor() {
    this.browser = null;
    this.launchPromise = null;
    this.launchCount = 0;
    this.sigtermRegistered = false;

    this._registerProcessHandlers();
  }

  _registerProcessHandlers() {
    if (this.sigtermRegistered) return;
    this.sigtermRegistered = true;

    const cleanup = async (signal) => {
      logger.info(`[BrowserManager] Process received ${signal}. Closing Chromium singleton...`);
      await this.closeBrowser().catch(() => {});
    };

    process.once('SIGTERM', () => cleanup('SIGTERM'));
    process.once('SIGINT', () => cleanup('SIGINT'));
  }

  /**
   * Lazily launches or retrieves the existing Chromium singleton instance.
   * If the browser previously disconnected or crashed, automatically relaunches.
   *
   * @returns {Promise<import('puppeteer').Browser|null>}
   */
  async getBrowser() {
    // If browser is healthy and connected, return it
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }

    // Single-flight launch guard to prevent concurrent launches
    if (this.launchPromise) {
      return this.launchPromise;
    }

    this.launchPromise = (async () => {
      const puppeteer = await loadPuppeteer();
      if (!puppeteer) {
        logger.warn('[BrowserManager] Puppeteer module is not available.');
        return null;
      }

      const launchArgs = [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--no-zygote',
        '--disable-extensions',
        '--disable-background-networking'
      ];

      const launchOptions = {
        headless: 'new',
        args: launchArgs
      };

      // Detect Windows Chrome installation if executable path is not explicitly set
      if (process.env.PUPPETEER_EXECUTABLE_PATH) {
        launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
      } else if (process.platform === 'win32') {
        const defaultChromePaths = [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
        ];
        for (const p of defaultChromePaths) {
          if (fs.existsSync(p)) {
            launchOptions.executablePath = p;
            break;
          }
        }
      }

      logger.info('[BrowserManager] Launching Chromium singleton process...');
      const browser = await puppeteer.launch(launchOptions);
      this.launchCount++;
      this.browser = browser;

      // Automatically handle disconnects / crashes
      browser.once('disconnected', () => {
        logger.warn('[BrowserManager] Chromium process disconnected or terminated. Resetting singleton.');
        this.browser = null;
        this.launchPromise = null;
      });

      logger.info(`[BrowserManager] Chromium launched successfully (pid: ${browser.process()?.pid || 'unknown'}, total launches: ${this.launchCount}).`);
      return browser;
    })().finally(() => {
      this.launchPromise = null;
    });

    return this.launchPromise;
  }

  /**
   * Creates a dedicated Chromium Page configured for fast PDF generation.
   * Disables unnecessary external resource fetching (images, fonts, stylesheets)
   * while preserving data URIs and inline HTML content.
   *
   * @returns {Promise<{ page: import('puppeteer').Page, close: Function }>}
   */
  async createManagedPage() {
    const browser = await this.getBrowser();
    if (!browser) {
      return null;
    }

    const page = await browser.newPage();

    try {
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const resourceType = req.resourceType();
        const url = req.url();
        // Allow data URIs; block external heavy media, fonts, and scripts
        if (['image', 'media', 'font', 'stylesheet', 'script'].includes(resourceType) && !url.startsWith('data:')) {
          req.abort();
        } else {
          req.continue();
        }
      });
    } catch (err) {
      logger.warn(`[BrowserManager] Request interception setup warning: ${err.message}`);
    }

    return {
      page,
      close: async () => {
        try {
          if (!page.isClosed()) {
            await page.close();
          }
        } catch (e) {
          logger.warn(`[BrowserManager] Error closing page: ${e.message}`);
        }
      }
    };
  }

  /**
   * Closes the singleton Chromium process
   */
  async closeBrowser() {
    if (this.browser) {
      try {
        await this.browser.close();
        logger.info('[BrowserManager] Chromium singleton closed cleanly.');
      } catch (err) {
        logger.warn(`[BrowserManager] Error during browser close: ${err.message}`);
      } finally {
        this.browser = null;
        this.launchPromise = null;
      }
    }
  }

  /**
   * Returns total Chromium launch count across application lifetime
   */
  getLaunchCount() {
    return this.launchCount;
  }

  /**
   * Resets launch counter (for test assertions)
   */
  resetLaunchCount() {
    this.launchCount = 0;
  }
}

export const browserManager = new BrowserManager();
export default browserManager;
