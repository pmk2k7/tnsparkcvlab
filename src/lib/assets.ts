/**
 * Resolve a file that lives in `public/` (for example `help/cat-object.png`).
 *
 * The app is built with a relative base so it can be served from the site root
 * (Netlify) or from a sub-folder (GitHub Pages serves it at `/<repo>/`). Hard
 * coded `/help/...` URLs ignore that sub-folder and 404 on GitHub Pages, so
 * every public asset must go through this helper.
 */
export function publicAsset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}
