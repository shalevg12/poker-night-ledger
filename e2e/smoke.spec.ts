import { test, expect, type Page } from '@playwright/test'

// Needs VITE_SUPABASE_URL/ANON_KEY pointing at a Supabase with migrations applied.
const phone = { viewport: { width: 375, height: 812 } }
test.use(phone)
test.setTimeout(60_000) // two phones wait for each other; without realtime they poll

async function seat(page: Page, chair: number, name: string) {
  await page.getByRole('button', { name: `כיסא ${chair} פנוי` }).click()
  await page.getByLabel('שם השחקן').fill(name)
  await page.getByRole('button', { name: /להושיב עם/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('full night: open on a table, seat, invite, re-buy, undo, count, settle', async ({ page, browser }) => {
  // Nothing opens by itself. The + is the way in. (Needs a database without active tables.)
  await page.goto('/')
  await page.getByRole('button', { name: 'פתיחת שולחן' }).click()
  await expect(page.getByText('השולחן מוכן')).toBeVisible()
  const table = page.url()

  // The admin seats three players with ₪50 each.
  await seat(page, 1, 'שלו')
  await seat(page, 2, 'דני')
  await seat(page, 4, 'אבי')
  await expect(page.getByTestId('bank')).toHaveText('₪150')

  // A name that is already at the table is refused.
  await page.getByRole('button', { name: 'כיסא 3 פנוי' }).click()
  await page.getByLabel('שם השחקן').fill('דני')
  await page.getByRole('button', { name: /להושיב עם/ }).click()
  await expect(page.getByText('כבר יש דני בשולחן')).toBeVisible()
  await page.getByRole('button', { name: 'סגירה' }).click()

  // Re-buys: default for two players, another amount undone.
  for (const name of ['שלו', 'דני']) {
    await page.getByRole('button', { name: new RegExp(`^${name},`) }).click()
    await page.getByRole('dialog').getByRole('button', { name: /עוד ₪50/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await page.getByRole('button', { name: /^אבי,/ }).click()
  await page.getByRole('button', { name: 'סכום אחר' }).click()
  await page.getByLabel('סכום אחר בשקלים').fill('70')
  await page.getByRole('button', { name: 'כניסה של ₪70' }).click()
  await expect(page.getByTestId('bank')).toHaveText('₪320')
  await page.getByRole('button', { name: /^אבי,/ }).click()
  await page.getByRole('button', { name: /ביטול כניסה שנייה/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /עוד ₪50/ }).click()
  await expect(page.getByTestId('bank')).toHaveText('₪300')

  // A friend joins from the WhatsApp link, which must not carry the host token.
  const href = await page.getByRole('link', { name: 'הזמנה בוואטסאפ' }).getAttribute('href')
  const text = decodeURIComponent(href!)
  const token = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('pnl:host:'))![1] as string)
  expect(text).not.toContain(token)
  const invite = text.match(/https?:\/\/\S+$/)![0]
  expect(invite.startsWith(table)).toBe(true)

  const guestPhone = await browser.newContext(phone)
  const guest = await guestPhone.newPage()
  // Without the link they still find the table, but only to watch.
  await guest.goto('/')
  await guest.getByRole('button', { name: /פרטי השולחן/ }).click()
  await expect(guest.getByText('כדי להתיישב, בקשו מהמנהל קישור הזמנה')).toBeVisible()
  await expect(guest.getByRole('button', { name: /פנוי/ })).toHaveCount(0)
  await expect(guest.getByRole('button', { name: 'פתיחת שולחן חדש' })).toBeVisible()
  await expect(guest.getByRole('button', { name: 'טבלת הדירוג' })).toBeVisible()
  await guest.goto(invite)
  await guest.getByRole('button', { name: 'כיסא 7 פנוי' }).click()
  await guest.getByLabel('השם שלך').fill('יוסי')
  await guest.getByRole('button', { name: /להתיישב עם/ }).click()
  await expect(guest.getByRole('button', { name: 'עוד ₪50 ליוסי' })).toBeVisible()
  await expect(guest.getByRole('button', { name: /סיום|הגדרות/ })).toHaveCount(0)
  // The admin's phone follows.
  await expect(page.getByTestId('bank')).toHaveText('₪350', { timeout: 15_000 })

  // They leave losing ₪20 with half of it paid, the admin's phone follows, and the admin cancels it.
  await guest.getByRole('button', { name: 'לקום', exact: true }).click()
  await guest.getByLabel('כמה ז׳יטונים יש לך?').fill('300')
  await expect(guest.getByText('הפסד ₪20')).toBeVisible()
  await guest.getByRole('button', { name: 'המשך' }).click()
  await guest.getByRole('button', { name: 'העברתי בביט ל...' }).click()
  await guest.getByRole('button', { name: 'שלו', exact: true }).click()
  await guest.getByLabel('כמה? (₪)').fill('10')
  await guest.getByRole('button', { name: 'לקום מהשולחן' }).click()
  await expect(guest.getByText(/כדי לחזור עם כניסה חדשה/)).toBeVisible()
  await expect(page.getByTestId('bank')).toHaveText('₪320', { timeout: 15_000 })
  await page.getByRole('button', { name: /פרטי השולחן/ }).click()
  await page.getByRole('button', { name: 'ביטול הקימה של יוסי' }).click()
  await page.getByRole('button', { name: 'ביטול הקימה', exact: true }).click()
  await expect(page.getByText('קמו מהשולחן')).toHaveCount(0)
  await page.getByRole('button', { name: 'סגירה' }).click()
  await expect(page.getByTestId('bank')).toHaveText('₪350')

  // This time for real, then back on another chair with a new buy-in, asked before added.
  await expect(guest.getByRole('button', { name: 'עוד ₪50 ליוסי' })).toBeVisible({ timeout: 15_000 })
  await guest.getByRole('button', { name: 'לקום', exact: true }).click()
  await guest.getByLabel('כמה ז׳יטונים יש לך?').fill('300')
  await guest.getByRole('button', { name: 'המשך' }).click()
  await guest.getByRole('button', { name: 'העברתי בביט ל...' }).click()
  await guest.getByRole('button', { name: 'שלו', exact: true }).click()
  await guest.getByRole('button', { name: 'לקום מהשולחן' }).click()
  await guest.getByRole('button', { name: 'כיסא 8 פנוי' }).click()
  await guest.getByRole('button', { name: /כניסה חדשה של/ }).click()
  await guest.getByRole('button', { name: 'עוד ₪50 ליוסי' }).click()
  await expect(guest.getByText('סך הכול הכניסות שלך יהיו ₪150')).toBeVisible()
  await guest.getByRole('button', { name: 'ביטול', exact: true }).click()
  await expect(page.getByTestId('bank')).toHaveText('₪370', { timeout: 15_000 })

  // Count: 40 short, then balanced.
  await page.getByRole('button', { name: 'סיום' }).click()
  await page.getByLabel('ז׳יטונים של שלו').fill('1300')
  await page.getByLabel('ז׳יטונים של יוסי').fill('1100')
  await page.getByLabel('ז׳יטונים של דני').fill('500')
  await page.getByLabel('ז׳יטונים של אבי').fill('760')
  await expect(page.getByText('חסרים 40 ז׳יטונים. ספרו שוב לפני שסוגרים')).toBeVisible()
  await expect(page.getByRole('button', { name: 'סגירת הערב' })).toBeDisabled()
  await expect(guest.getByText('סופרים ז׳יטונים')).toBeVisible({ timeout: 15_000 })
  await page.getByLabel('ז׳יטונים של אבי').fill('800')
  await page.getByRole('button', { name: 'סגירת הערב' }).click()

  // Settlement on both phones.
  for (const p of [page, guest]) {
    await expect(p.getByRole('heading', { name: 'המקום הראשון: יוסי' })).toBeVisible({ timeout: 15_000 })
    // Results 40, 30, -50, -20. The ₪20 that יוסי paid שלו leaves 60 and 10 to receive.
    await expect(p.getByTestId('paid')).toHaveText(/יוסי.*שלו.*₪20/)
    await expect(p.getByTestId('transfer')).toHaveText([/דני.*יוסי.*₪50/, /אבי.*יוסי.*₪10/, /אבי.*שלו.*₪10/])
  }

  // The next table. The ended one left the scroller and is reached through the leaderboard.
  const ended = page.url()
  await page.getByRole('button', { name: 'שולחן חדש' }).click()
  await expect(page.getByText('השולחן מוכן')).toBeVisible()
  await expect(page.getByRole('button', { name: /פרטי השולחן/ })).toHaveCount(1)
  const second = page.url()
  await page.getByRole('button', { name: 'טבלת הדירוג' }).click()
  await page.getByRole('button', { name: 'ערבים' }).click()
  await page.getByRole('main').getByRole('link').first().click()
  await expect(page).toHaveURL(ended)
  await page.getByRole('button', { name: 'חזרה לשולחן' }).click()
  await expect(page).toHaveURL(second)

  // "+ ערב חדש" opens an empty table like everywhere else, next to the one still open.
  await page.getByRole('button', { name: 'טבלת הדירוג' }).click()
  await page.getByRole('button', { name: /ערב חדש/ }).click()
  await expect(page.getByText('השולחן מוכן')).toBeVisible()
  await expect(page.getByRole('button', { name: /פרטי השולחן/ })).toHaveCount(2)

  // The recovery code moves the management to the guest's phone.
  await page.getByRole('button', { name: 'הגדרות השולחן' }).click()
  const code = await page.locator('.recovery-code').innerText()
  await guest.getByRole('button', { name: 'טבלת הדירוג' }).click()
  await guest.getByRole('button', { name: /קוד שחזור/ }).click()
  await guest.getByLabel('קוד שחזור').fill(code)
  await guest.getByRole('button', { name: 'שחזור הניהול' }).click()
  await expect(guest.getByRole('button', { name: /ערב חדש/ })).toBeVisible()

  // The new manager can close the empty table, and it leaves the list. The one opened before it stays.
  await guest.goto(page.url())
  await guest.getByRole('button', { name: 'סיום' }).click()
  await guest.getByRole('button', { name: 'סגירת השולחן' }).click()
  await expect(guest.getByRole('button', { name: 'פתיחת שולחן' })).toBeVisible()
  await expect(guest.getByRole('button', { name: /פרטי השולחן/ })).toHaveCount(1)
  await guestPhone.close()
})
