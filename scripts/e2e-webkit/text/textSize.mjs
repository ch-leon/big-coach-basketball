/** Set the saved text size and its root attributes in a WebKit screen setup. */
export async function textSize(page, size) {
  await page.evaluate((size) => {
    window.__nrlState().settings.textSize = size;
    const root = document.documentElement;
    if (size === 'normal') { root.removeAttribute('data-text-size'); root.style.removeProperty('--nrl-text-scale'); return; }
    root.setAttribute('data-text-size', size);
    root.style.setProperty('--nrl-text-scale', size === 'large' ? '1.15' : '1.3');
  }, size);
  await page.waitForTimeout(200);
}
