# Le Maquillage AR Studio Update

## Hairstyle catalog

The browser AR catalog now contains HS001–HS018. `src/config/hairstyles.js` is the source of truth for each hairstyle's ID, name, gender, compatible face shapes, length, texture, and GLB path. The catalog rejects duplicate IDs during module initialization. Every entry uses its matching `public/models/HS###.glb` asset and a GLB-derived reference preview at `public/hairstyle-references/HS###.png`.

The catalog opens in **Recommended for You** mode and derives recommendations from the face shape saved by the existing profile onboarding flow. Recommendations are matched against each catalog item's `faceShapes` metadata. The project does not currently contain a face-shape classifier: MediaPipe supplies face landmarks and pose for AR tracking, while the onboarding profile asks the user to select a face shape. This update preserves that distinction and does not modify face tracking.

Users can switch between **Recommended for You** and **All Hairstyles** at any time. Face shape, hair length, and hair texture filters are combined with the selected view. Each card shows its model preview, name, ID, gender, length, texture, compatible face shapes, and whether it is recommended for the saved profile. The count and empty state update with the filters.

## Existing AR behavior

The change preserves the existing GLB loading and alignment, Head Reference and Scalp classification, face occlusion, MediaPipe implementation, One Euro filters, camera setup, hair color switching, hairstyle selection, and responsive studio layout. No model transforms or tracking behavior were changed. The existing cream and burgundy design tokens, fonts, buttons, and card styles are reused for the catalog controls.

## Files updated for the catalog

- `index.html` — catalog view buttons and face-shape, length, and texture selectors.
- `src/config/hairstyles.js` — full 18-entry catalog metadata and model/reference paths.
- `src/main.js` — catalog-based recommendation and filtering, counts, empty states, card metadata, and onboarding profile integration.
- `src/style.css` — responsive catalog toolbar, filters, labels, thumbnails, and recommendation badges, using existing design tokens.
- `public/hairstyle-references/HS001.png` through `HS018.png` — transparent previews rendered from the matching GLB hair meshes.
- `dist/` — production build output.

## Verification

- `npm run build` passed. Vite reports the existing large JavaScript chunk advisory (>500 kB).
- A catalog integrity check found 18 unique IDs and a matching GLB and preview PNG for every entry.
- Browser smoke check with an Oval profile: **Recommended for You** displayed 9 catalog matches; **All Hairstyles** displayed 18.
- Combined filters Square + Long + Wavy returned only HS015. Square + Long + Curly showed the no-match message. Clearing filters and switching back to recommendations returned 9 results without repeating onboarding.
- At a 390 px mobile viewport, the view switch, stacked attribute filters, color panel, and hairstyle card remained usable.
- Camera permission was not granted, so live webcam and head movement were not tested. No face tracking or MediaPipe behavior was changed.

## Run

From the project root, run `npm install` and `npm run dev`, then open the localhost URL printed by Vite. Complete the profile onboarding to enter the studio. `npm run build` generates the production bundle in `dist/`.
