# Implementation plan — customer map parity

1. Add regression assertions first for search sheet detents/content, accepted driver summary, route polyline and protected home-screen scope.
2. Replace the search sheet's JS-thread PanResponder/height animation with a clipped Reanimated sheet controlled by Gesture Handler; set compact and expanded detents to match the supplied screenshots.
3. Add the pickup/destination/fare/safety/cancel section below the compact search content so it is revealed by upward drag.
4. Refine the accepted-state collapsed panel with existing driver, vehicle, contact and payment data while preserving the expanded details view and live route.
5. Run regression checks and Expo TypeScript checks through GitHub Actions; inspect the resulting PR and report any physical-device-only verification still needed.

No changes to customer home screen, database, secrets, signing keys, provider apps, or Play Store release.
