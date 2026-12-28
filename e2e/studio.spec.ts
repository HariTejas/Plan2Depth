import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { demoPlan } from '../src/domain/demo'

async function exportFile(page: Page, label: string) {
  await page.getByText('Export', { exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: label }).click()
  const download = await downloading
  const path = await download.path()
  expect(path).toBeTruthy()
  return readFile(path!)
}
async function clickPlanPoint(page: Page, x: number, y: number) {
  const point = await page.locator('.review-center svg[aria-label="Floor plan drawing"]').evaluate((node, coords) => {
    const svg = node as SVGSVGElement
    const position = new DOMPoint(coords.x * 1000, coords.y * (1000 / 1.4)).matrixTransform(svg.getScreenCTM()!)
    return [position.x, position.y]
  }, { x, y })
  await page.mouse.click(point[0], point[1])
}
test('demo studio edits, walks, saves, reopens and exports real assets', async ({ page }) => {
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', req => { if (req.url().includes('/api/')) requests.push(req.url()) })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('button', { name: 'Try demo' }).click()
  await expect(page.locator('.studio-viewport canvas')).toBeVisible()
  await expect(page.getByText('2.7432 m', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Sage wall colour' }).click()
  await page.getByRole('button', { name: 'Marble', exact: true }).click()
  await page.getByRole('button', { name: 'Lighting', exact: true }).click()
  await page.getByRole('button', { name: 'Night', exact: true }).click()
  await page.getByRole('slider', { name: /Global brightness/ }).press('Home')
  await page.getByRole('slider', { name: /Global brightness/ }).press('ArrowRight')
  await page.getByRole('button', { name: 'Day', exact: true }).click()
  await page.getByRole('slider', { name: /Global brightness/ }).press('End')
  await page.getByRole('button', { name: 'Walkthrough', exact: true }).click()
  await expect(page.getByText('Eye height · 1.65 m')).toBeVisible()
  await expect(page.getByText('Click or drag to look')).toBeVisible()
  await page.getByRole('button', { name: 'Reset camera', exact: true }).click()
  await page.locator('.studio-viewport canvas').click({ position: { x: 250, y: 200 } })
  const walkCanvas = page.locator('.studio-viewport canvas')
  const before = await walkCanvas.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await page.keyboard.down('w')
  await expect.poll(async () => (await walkCanvas.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())) === before).toBe(false)
  await page.keyboard.up('w')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Walkthrough', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Top view', exact: true }).click()
  await page.getByRole('button', { name: 'Furniture', exact: true }).click()
  await page.getByRole('textbox', { name: 'Search furniture' }).fill('armchair')
  await page.getByRole('button', { name: /Armchair/ }).click()
  const viewport = page.locator('.studio-viewport canvas')
  const rect = (await viewport.boundingBox())!
  await page.mouse.click(rect.x + rect.width * .46, rect.y + rect.height * .58)
  await expect(page.getByRole('heading', { name: 'Furniture properties' })).toBeVisible()
  await page.getByRole('spinbutton', { name: 'X (m)' }).fill('-3.1')
  await page.getByRole('spinbutton', { name: 'X (m)' }).press('Enter')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: /Courtyard Apartment.*Demo project/ }).click()
  await expect(page.getByRole('button', { name: 'Marble', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const json = JSON.parse((await exportFile(page, 'Project JSON')).toString())
  expect(json.furniture).toHaveLength(14)
  expect(json.furniture.at(-1)).toMatchObject({ kind: 'armchair', x: -3.1 })
  expect(json.appearance.living.color).toBe('#a9b59a')
  expect(json.lighting.brightness).toBe(3)
  const png = await exportFile(page, 'PNG screenshot')
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect(png.readUInt32BE(16)).toBeGreaterThan(500)
  const glb = await exportFile(page, 'GLB model')
  expect(glb.subarray(0, 4).toString()).toBe('glTF')
  const payload = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString())
  expect(payload.meshes.length).toBeGreaterThan(20)
  expect(payload.textures.length).toBeGreaterThan(1)
  expect(payload.nodes.some((node: { name?: string }) => node.name === 'Living_room' || node.name === 'Living room')).toBe(true)
  expect(payload.cameras).toBeUndefined()
  expect(requests).toEqual([])
  await page.getByRole('button', { name: 'Plan2Depth' }).click()
  await page.locator('input[aria-label="Import project JSON"]').setInputFiles({
    name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)),
  })
  await expect(page.getByRole('textbox', { name: 'Project name' })).toHaveValue('Courtyard Apartment')
  expect(errors).toEqual([])
})
test('uploaded PNG previews via FastAPI, retries mocked extraction and calibrates', async ({ page, request }) => {
  const health = await request.get('/api/health')
  expect(health.ok(), 'Start FastAPI on port 8000 before running browser tests').toBeTruthy()
  await page.goto('/')
  await page.getByRole('button', { name: 'Plan', exact: true }).click()
  const image = await page.locator('.preview-canvas').screenshot()
  let attempts = 0
  await page.route('**/api/extract', async route => {
    attempts++
    if (attempts === 1) {
      await route.fulfill({ status: 429, json: { detail: 'Gemini rate limit reached. Try again.' } })
    } else {
      await route.fulfill({ json: { plan: { ...demoPlan, wallHeight: { value: 3, unit: 'm', source: 'extracted' } }, aspect: 1.4 } })
    }
  })
  await page.getByRole('button', { name: 'Upload floor plan', exact: true }).click()
  await page.locator('dialog input[type=file]').setInputFiles({ name: 'Test Apartment.png', mimeType: 'image/png', buffer: image })
  await expect(page.locator('.upload-preview image')).toBeVisible()
  await page.getByRole('button', { name: 'Analyze floor plan' }).click()
  await expect(page.getByRole('alert')).toContainText('rate limit reached')
  await page.getByRole('button', { name: 'Retry analysis' }).click()
  await expect(page.getByRole('heading', { name: 'Review geometry' })).toBeVisible()
  await expect(page.getByText('3.0000 m', { exact: true })).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Manual wall height', exact: true }).fill('2.9')
  await page.getByRole('spinbutton', { name: 'Manual wall height', exact: true }).press('Enter')
  await expect(page.getByText('2.9000 m', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Calibrate using two points' }).click()
  await clickPlanPoint(page, .1, .5)
  await clickPlanPoint(page, .6, .5)
  await page.getByRole('spinbutton', { name: 'Actual distance' }).fill('6')
  await page.getByRole('button', { name: 'Apply scale' }).click()
  await expect(page.getByText('Calibrated from two plan points')).toBeVisible()
  await page.getByRole('button', { name: 'Open 3D studio' }).click()
  await expect(page.locator('.studio-viewport canvas')).toBeVisible()
  const json = JSON.parse((await exportFile(page, 'Project JSON')).toString())
  expect(json.demo).toBe(false)
  expect(json.manualHeight).toBe(2.9)
  expect(json.calibration.widthMetres).toBeCloseTo(12, 1)
  await page.reload()
  await page.getByRole('button', { name: /Test Apartment.*Floor plan project/ }).click()
  await expect(page.locator('.left-plan image')).toHaveAttribute('href', /^data:image\/png;base64,/)
  expect(attempts).toBe(2)

  await page.route('**/api/preview', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...await response.json(), savedAnalysis: true } })
  })
  await page.route('**/api/extract', route => route.fulfill({
    json: { plan: demoPlan, aspect: 1.4, reused: true },
  }))
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await page.locator('dialog input[type=file]').setInputFiles({ name: 'Renamed Apartment.png', mimeType: 'image/png', buffer: image })
  await expect(page.getByText('Analysis is saved for this page.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Use saved analysis' }).click()
  await expect(page.getByText('Opened saved analysis. No Gemini credits used.')).toBeVisible()
})
