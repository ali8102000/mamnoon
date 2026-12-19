# Customer map and tracking sheet — design

## Intent
Match the supplied three-screen reference sequence in the customer request flow: a realistic full map with a compact search sheet, an upward-expanded request-details sheet, then an accepted-trip map with a live road route and a compact driver/payment card.

## Goals
- Keep the customer home screen untouched.
- During search, show a real map over roughly 54% of the screen and a bottom sheet with a visible search illustration, title and urgency action.
- Drag upward to reveal pickup, destination, fare, safety note and cancel action; drag downward to return to the compact search state.
- After acceptance, retain the real road polyline and show driver identity, vehicle model/plate, call/chat actions and payment/balance details in the visible lower sheet.
- Preserve existing Supabase request lifecycle, GPS, provider pins, routing providers, fare/payment logic and cancellation behavior.

## Non-goals / anti-goals
- No home-screen redesign, database/schema changes, role changes, signing changes, provider-app changes, or fabricated route geometry.
- Do not claim pixel-perfect equivalence without a physical-device screenshot comparison.

## Approaches
1. Keep the existing PanResponder/height animation and add content. Fastest, but gesture motion remains JS-thread driven and current collapsed state hides too much.
2. Use a fixed-height clipped sheet with Reanimated shared progress and Gesture Handler; keep the map and existing backend/routing logic. **Chosen**: smooth UI-thread drag, predictable collapsed/expanded detents, minimal backend risk.
3. Replace the map stack or route provider. Rejected: unnecessary and risks changing live GPS/routing behavior.

## Implementation decisions
- Expo SDK 54, React Native 0.81, TypeScript, react-native-reanimated 4.1 and react-native-gesture-handler already exist in the customer app.
- Search sheet: 46% visible at rest, 88% expanded; content order follows the supplied reference.
- Accepted sheet: show a useful driver/vehicle/contact/payment summary while collapsed; retain the existing full details scroll view when expanded.
- Use only existing request/profile/vehicle/wallet/payment data. Missing optional fields remain omitted or use existing fallbacks.
- Keep existing road route coordinates and traffic overlays; emphasize the route with a white casing and blue centerline.

## Validation
- Add static regression checks for detents, gesture-driven progress, required search details, accepted driver/vehicle/contact/payment content, real road-route rendering, and preservation of existing actions.
- Run the customer Expo typecheck and regression workflow. A physical Android check is still required for map rendering, safe-area fit, gesture handoff and route appearance.
