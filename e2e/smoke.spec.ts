import { test, expect } from '@playwright/test'

// Needs VITE_SUPABASE_URL/ANON_KEY pointing at a Supabase with migrations applied.
test.use({ viewport: { width: 375, height: 812 } })

test('full night: group, buy-ins, count mismatch then balance, settle', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('שם החבורה').fill('חבורת בדיקה')
  await page.getByLabel(/שחקנים/).fill('שלו\nדני\nאבי\nיוסי')
  await page.getByRole('button', { name: 'צור חבורה' }).click()
  await expect(page.getByText('קוד שחזור למארח')).toBeVisible()
  await page.getByRole('button', { name: 'המשך' }).click()
  await page.getByRole('button', { name: /פתח ערב/ }).click()

  const buyIn = async (name: string, amount: string) => {
    await page.getByRole('button', { name: /\+ כניסה/ }).click()
    await page.getByRole('dialog').getByRole('button', { name }).click()
    await page.getByLabel('סכום (₪)').fill(amount)
    await page.getByRole('button', { name: 'אשר' }).click()
  }
  await buyIn('שלו', '50'); await buyIn('שלו', '50')
  await buyIn('דני', '100'); await buyIn('אבי', '100'); await buyIn('יוסי', '50')
  await expect(page.getByText(/3,500 זיטונים בקופה/)).toBeVisible()

  await page.getByRole('button', { name: 'ספירה' }).click()
  await page.getByLabel('זיטונים של שלו').fill('1300')
  await page.getByLabel('זיטונים של יוסי').fill('900')
  await page.getByLabel('זיטונים של דני').fill('500')
  await page.getByLabel('זיטונים של אבי').fill('760')
  await expect(page.getByText('חסרים 40 זיטונים — ספרו שוב לפני שסוגרים')).toBeVisible()
  await expect(page.getByRole('button', { name: 'סיים ספירה' })).toHaveAttribute('aria-disabled', 'true')
  await page.getByLabel('זיטונים של אבי').fill('800')
  await page.getByRole('button', { name: 'סיים ספירה' }).click()

  await expect(page.getByText('יוסי לוקח את הערב')).toBeVisible()
  await expect(page.getByTestId('transfer')).toHaveCount(3)
})
