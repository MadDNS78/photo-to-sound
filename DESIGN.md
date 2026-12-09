# SoundScape / Lakeform

## Art direction

Minimal Scandinavian editorial design. Use neutral black, white and grays across the interface. Photography carries all color. Explore uses the full-bleed misty lake photograph. The supplied 22-line waveform is decorative and shares the photo’s crop. Its center is anchored to the waterline in the source image. Wider screens place the editorial copy to the left over a localized contrast gradient. Portrait layouts keep the wave inside the photo and place the copy and glass actions below it as the reflection fades into the dark canvas. Moment overlays, collection thumbnails and Signal Lab plots use their actual source data.

Photography provides emotion. Typography provides hierarchy. Glass provides interaction. The waveform provides identity.

## Typography and tokens

Use locally served Inter Variable. Headlines use regular to medium weight, at 48–56 px on desktop and 32–40 px on mobile. Body text is 14–16 px. Metadata uses 11–12 px with subtle tracking. Control text is 13 px, with 44 px minimum targets. Playback time uses tabular figures.

| Token | Value | Role |
|---|---|---|
| Canvas | `#101010` | Page and image surround |
| Ink | `#FFFFFF` | Main text, active trace and focus |
| Secondary ink | `#C3C3C3` | Body text and metadata |
| Glass fill | White at 9% | Panels and secondary controls |
| Glass hover | White at 17% | Hover feedback |
| Glass border | White at 18% | Surface edges and separators |
| Control border | White at 46% | Interactive boundaries |
| Blur | 24 px | Translucent surfaces |
| Surface / control radius | 24 px / pill | Cards and controls |

Shared tokens and Material UI overrides live in `web/ui/theme.js`. MUI provides the button and native selector foundation. The theme also styles shared glass icon buttons, text inputs, and native playback and crop sliders. Layout and photography treatments live in `web/style.css`.

## Small controls

Use the small size for all CTAs, buttons, text fields, selectors, checkboxes and sliders across Explore, the player, Collection, dialogs and the Signal Lab. MUI buttons default to `size="small"`. Shared control tokens define 13 px text, 16 px icons, 14 px checkbox marks and 12 px slider thumbs. Play/Pause and Loop use 44 × 44 px icon buttons. Text buttons, inputs and clickable checkbox labels keep a 44 px minimum touch target. The collection photo and its text share one clickable card surface.

## Screens and states

- **Explore** pairs the wooded lake reflection with compact glass Import a photo and Use camera actions.
- **Moment and saved detail** use the photograph to inform the full-width backdrop. A lighter fade reveals more detail in the photo at its original proportions. The measured contour stays visible. The file or saved title appears as secondary metadata below the Listen heading. A wide translucent surface groups a circular Play/Pause button, a layered audio envelope, seek slider, Loop toggle, mood selector, and labeled Save and Share icons. The layered envelope uses percentiles of the actual rendered PCM amplitude. On the photograph, the envelope follows the extracted line and uses the same contour timeline as the playback marker. The miniature contour on the interpretation row uses the actual extracted profile. The suggested mood appears when it differs from the current mood. Image interpretation discloses contour visibility and region controls. Musical interpretation opens with the player. New captures open with Quantize pitch checked and show the root, scale and register controls. Saved interpretations restore their stored settings. Reduced motion keeps the still contour.
- **Collection** uses glass photo cards with measured contour thumbnails, title, mood and duration. The empty state points to Explore.
- **Dialogs** use readable glass over a darkened backdrop. The share formats and delete confirmation retain their existing behavior.
- **Signal Lab** uses the same controls and neutral trace styling for its contour and audio plots.

## Accessibility

Maintain at least 44 px touch targets, visible keyboard focus and AA text contrast. Darken photographs behind overlaid text and give dialogs a near-opaque neutral backing for readability. Use labels and state text alongside visual cues. Honor reduced motion. Stack the photo and player on narrow screens while retaining the same reading order and controls.

## Lakeform image

The [misty lake photograph](web/assets/mist-lake.jpg) supplied for this review is the Explore background. The original framing is used on wide screens, and the mobile crop favors the wooded shoreline.
