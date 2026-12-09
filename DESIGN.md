# SoundScape / Lakeform

## Art direction

Minimal Scandinavian editorial design. Use neutral black, white and grays across the interface. Photography carries all color. Explore uses the full-bleed Lakeform photograph with left-aligned white copy over a restrained dark gradient. The existing claim, supporting line and “Explore. Listen. Create.” sit directly on the photo. The supplied 22-line waveform crosses the lake reflection in translucent white as a decorative overlay. Moment overlays, collection thumbnails and Signal Lab plots use their actual source data.

Photography provides emotion. Typography provides hierarchy. Glass provides interaction. The waveform provides identity.

## Typography and tokens

Use locally served Inter Variable. Headlines use regular to medium weight, at 48–56 px on desktop and 32–40 px on mobile. Body text is 14–16 px. Metadata uses 11–12 px with subtle tracking. CTA text is 12–14 px, with 44 px minimum targets. Playback time uses tabular figures.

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

## Screens and states

- **Explore** pairs the wooded lake reflection with compact glass Import a photo and Use camera actions.
- **Moment and saved detail** use the photograph to inform the full-width backdrop. The original proportions and measured contour stay visible, and the file or saved title appears as secondary metadata below the Listen heading. A wide translucent surface groups a circular Play/Pause button, a layered audio envelope, seek slider, Loop toggle, mood selector, and labeled Save and Share icons. The layered envelope uses percentiles of the actual rendered PCM amplitude. On the photograph, the envelope follows the extracted line and uses the same contour timeline as the playback marker. The miniature contour on the interpretation row uses the actual extracted profile. The suggested mood appears when it differs from the current mood. Image interpretation discloses contour visibility and region controls. Musical interpretation opens with the player. Quantize pitch remains opt-in, and enabling it reveals the root, scale and register controls. Reduced motion keeps the still contour.
- **Collection** uses glass photo cards with measured contour thumbnails, title, mood and duration. The empty state points to Explore.
- **Dialogs** use readable glass over a darkened backdrop. The share formats and delete confirmation retain their existing behavior.
- **Signal Lab** uses the same controls and neutral trace styling for its contour and audio plots.

## Accessibility

Maintain at least 44 px touch targets, visible keyboard focus and AA text contrast. Darken photographs behind overlaid text and give dialogs a near-opaque neutral backing for readability. Use labels and state text alongside visual cues. Honor reduced motion. Stack the photo and player on narrow screens while retaining the same reading order and controls.

## Lakeform image

[Lakeform hero](web/assets/lakeform-hero.jpg) is the Explore background. It was made with the built-in ImageGen tool and encoded as JPEG.

> Photorealistic landscape photograph, wide horizontal 3:2 intended as a website background. A completely still lake at dawn with a continuous irregular shoreline of deciduous trees, mist skimming the water, distinct mirrored reflections, blue-charcoal dusk tones on the left and restrained honey-colored sunlight entering from the far right. Flat wooded lakeside with no mountains. Put the tallest tree silhouettes near the middle distance, shoreline around 42% from top, preserve an expansive soft dark reflection in lower foreground to support white controls. Quiet, naturally exposed, cinematic editorial real photography. Only the landscape, no UI, lettering, illustrations, added waveforms, logos, borders or overlays.
