export const EYE_Y = 1.65;

// Steel frame constants (metres)
export const FRM_POST     = 0.050;   // RHS 50×50mm vertical posts
export const FRM_RAIL     = 0.040;   // RHS 40×40mm horizontal rails
export const FRM_BRK_W    = 0.040;   // bracket width
export const FRM_BRK_D    = 0.005;   // bracket depth (flat bar)
export const FRM_BASE_W   = 0.150;   // base plate 150mm
export const FRM_BASE_H   = 0.010;   // base plate 10mm thick
export const FRM_BRACE    = 0.030;   // RHS 30×30mm diagonal braces
export const FRM_OVERHANG = 0.100;   // post extends 10cm above monitors
export const FRM_WALL_T   = 0.003;   // 3mm wall thickness for hollow RHS
export const STEEL_DENSITY = 7850;   // kg/m³

// Cross-section area of hollow RHS: s²-(s-2t)² = 4t(s-t)
export function rhsArea(s) { return 4 * FRM_WALL_T * (s - FRM_WALL_T); }

// Peerless SR560M cart constants (metres) — from spec sheet
export const SR_COL_DIA    = 0.060;
export const SR_COL_WALL   = 0.003;
export const SR_LEG_W      = 0.060;
export const SR_LEG_H      = 0.025;
export const SR_LEG_LEN    = 0.380;
export const SR_CASTER_D   = 0.102;
export const SR_CASTER_W   = 0.032;
export const SR_CASTER_H   = 0.050;
export const SR_BRACKET_W  = 0.600;
export const SR_BRACKET_H  = 0.060;
export const SR_BRACKET_D  = 0.005;
export const SR_SHELF_W    = 0.350;
export const SR_SHELF_D    = 0.250;
export const SR_SHELF_T    = 0.005;
export const SR_WEIGHT     = 30;     // cart weight in kg (from spec)

// Room
export const ROOM_WALL_THICK = 0.23; // 23 cm

// Garage door
export const GARAGE_DOOR_DURATION = 7; // seconds for full travel
