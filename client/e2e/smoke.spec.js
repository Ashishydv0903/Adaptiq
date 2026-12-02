import { test, expect } from '@playwright/test';

test.describe('Full-Stack E2E Smoke Flow (mongodb-memory-server)', () => {
  test('register -> start interview -> answer 3 questions -> see report', async ({ page }) => {
    const uniqueEmail = `smoke_${Date.now()}@adaptiq.test`;

    page.on('dialog', async (dialog) => {
      await dialog.accept();
    });

    // 1. Register a fresh candidate account
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /create your account/i })).toBeVisible();

    await page.locator('input[name="name"]').fill('Smoke Test Candidate');
    await page.locator('input[name="email"]').fill(uniqueEmail);
    await page.locator('input[name="password"]').fill('SmokePass123!');
    await page.getByRole('button', { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/candidate\/dashboard/, { timeout: 20000 });
    await expect(page.getByText(/prebuilt practice interview tracks/i)).toBeVisible({ timeout: 15000 });

    // 2. Start an unproctored practice interview
    await page.getByRole('button', { name: /start practice/i }).first().click();
    await expect(page).toHaveURL(/\/interview\/.+/, { timeout: 20000 });
    await expect(page.getByRole('button', { name: /conclude/i })).toBeVisible({ timeout: 20000 });

    // 3. Answer 3 adaptive questions
    for (let qIdx = 0; qIdx < 3; qIdx++) {
      const submitNextBtn = page.getByRole('button', { name: /submit & next/i });
      const submitSolutionBtn = page.getByRole('button', { name: /submit solution|submit without running/i }).first();

      if (await submitNextBtn.isVisible().catch(() => false)) {
        const mcqPrompt = page.getByText(/select the best answer:/i);
        if (await mcqPrompt.isVisible().catch(() => false)) {
          await mcqPrompt.locator('..').locator('button').first().click();
        } else {
          const answerBox = page.locator('textarea').first();
          await expect(answerBox).toBeVisible({ timeout: 10000 });
          await answerBox.fill(
            `Answer ${qIdx + 1}: Separating stateless request handling, parameterized database indexing, and non-blocking async processing ensures high availability and predictable p95 response times.`
          );
        }

        const answerResponsePromise = page.waitForResponse(
          (res) => res.url().includes('/answer') && res.request().method() === 'POST',
          { timeout: 20000 }
        );
        await submitNextBtn.click();
        const ansRes = await answerResponsePromise;
        expect(ansRes.status()).toBeLessThan(400);
      } else if (await submitSolutionBtn.isVisible().catch(() => false)) {
        const answerResponsePromise = page.waitForResponse(
          (res) => res.url().includes('/answer') && res.request().method() === 'POST',
          { timeout: 20000 }
        );
        await submitSolutionBtn.click();
        const ansRes = await answerResponsePromise;
        expect(ansRes.status()).toBeLessThan(400);
      }
    }

    // 4. Conclude session (unless auto-completed) and verify report screen
    const concludeBtn = page.getByRole('button', { name: /conclude/i });
    if (await concludeBtn.isVisible().catch(() => false)) {
      await concludeBtn.click();
    }

    await expect(
      page.getByRole('heading', { name: /interview scorecard & feedback/i })
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/30-second candidate summary|interview completed/i).first()).toBeVisible();
  });

  test('zero-config demo tour: prefilled report drawer -> blurred snapshot -> root cause graph -> fairness DIF -> science widget -> reset', async ({
    page
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('demo-mode-bar')).toBeVisible({ timeout: 15000 });

    // 1. Open Alan Turing's prefilled completed report
    await page.getByTestId('demo-jump-report').click();
    await expect(page).toHaveURL(/\/interview\/.+/, { timeout: 20000 });
    await expect(page.getByTestId('open-score-drawer-btn')).toBeVisible({ timeout: 20000 });

    // 2. Open "How the score was computed" drawer and move What-If slider
    await page.getByTestId('open-score-drawer-btn').click();
    await expect(page.getByTestId('score-computation-drawer')).toBeVisible();
    await expect(page.getByTestId('shap-contrib-correctness')).toBeVisible();
    const drawerCloseBtn = page.getByRole('button', { name: /close score explanation drawer/i });
    await drawerCloseBtn.click();

    // 3. Integrity timeline blurred snapshot click-to-reveal
    await expect(page.getByTestId('integrity-timeline-section')).toBeVisible();
    await expect(page.getByTestId('evidence-snapshot-blur-overlay-0')).toBeVisible();
    await page.getByTestId('evidence-snapshot-toggle-0').click();
    await expect(page.getByTestId('evidence-snapshot-blur-overlay-0')).toBeHidden();

    // 4. Skill Graph highlighted root cause
    await page.getByTestId('demo-jump-skill-graph').click();
    await expect(page).toHaveURL(/\/skills\/graph/, { timeout: 20000 });
    await expect(page.getByTestId('skill-graph-root-cause-banner')).toBeVisible({ timeout: 15000 });

    // 5. Fairness DIF audit flagged Mantel-Haenszel Category C item
    await page.getByTestId('demo-jump-fairness').click();
    await expect(page).toHaveURL(/\/admin\/fairness\?tab=dif/, { timeout: 20000 });
    await expect(page.getByText(/Idiomatic Colloquial Monologue/i).first()).toBeVisible({ timeout: 15000 });

    // 6. About Science page + live theta slider
    await page.getByTestId('demo-jump-science').click();
    await expect(page).toHaveURL(/\/science/, { timeout: 15000 });
    await expect(page.getByTestId('formula-card-3pl')).toBeVisible();
    await page.getByTestId('science-theta-slider').fill('-1.5');
    await expect(page.getByTestId('cat-best-item')).toContainText(/Easy/i);

    // 7. Single-button Demo Reset
    await page.getByTestId('demo-reset-btn').click();
    await expect(page).toHaveURL(/\/interview\/.+/, { timeout: 25000 });
    await expect(page.getByTestId('demo-reset-toast')).toBeVisible({ timeout: 15000 });
  });
});
