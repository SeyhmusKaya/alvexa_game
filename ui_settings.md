# Okey 101 - UI Design Settings & Layout Configuration
**Date:** 2025-12-25
**Status:** Finalized (Approved by User)

This document serves as the "Source of Truth" for the UI layout settings. If the design is accidentally broken or needs to be restored, use these values.

---

## 1. Mobile Layout (< 768px Width OR < 600px Height)
*Target Devices: iPhone, Android Phones (Landscape)*

### Scaling & Margins
*   **Rack Scale:** `Base Scale * 0.85` (Reduced by 15%).
*   **Grid Margins:** Dynamic based on screen width.
*   **Discard Area Margin:** **10%** of Screen Width (`sceneW * 0.10`).

### Positioning (Vertical Shifts)
*   **User Card Gap:** **5%** of Screen Height (`sceneH * 0.05`) from Rack Top.
    *   *Note: Reverted from 8% to 5%.*
*   **Side Players (Left/Right):** Shifted **UP** by ~3% net.
    *   Code Logic: `baseY + (sceneH * 0.04)`.
*   **Top Discards (Players 1 & 2):** Shifted **DOWN** by ~3%.
    *   Code Logic: `baseY - (sceneH * 0.02)`.
*   **Bottom Discards (Players 0 & 3):** Standard alignment with Rack.

### Components
*   **Deck & Indicator:**
    *   **Location:** Detached from Board Container, placed on **Scene Root**.
    *   **Scale:** Matches **Rack Scale** exactly (1:1 visual size).
    *   **Alignment:** Deck Text Bottom aligns with Grid Bottom.
    *   **Gap:** Dynamic (`gap * 2.5`).
*   **Action Buttons:**
    *   **Type:** Circular Floating Buttons (Icon-like).
    *   **Position:** Left of the User Card.
*   **Fonts:**
    *   **Labels (Tek/Çift):** **44px** (Large for readability).

---

## 2. Tablet Layout (Width <= 1024px)
*Target Devices: iPad, Android Tablets (Landscape)*

### Scaling & Margins
*   **Grid Scale:** `Final Scale * 1.10` (Boosted 10%), capped at 1.6.
*   **Grid Side Margins:** `160 * uiScale` (Reduced to maximize grid width).
*   **Discard Area Margin:** **5%** of Screen Width (`sceneW * 0.05`).

### Positioning
*   **Top Discards (1 & 2):** Shifted **UP** 5% (`sceneH * 0.05`).
    *   **X-Alignment:** Strictly aligned with Bottom Discards.
*   **Bottom Discards (0 & 3):** Shifted **UP** 5%.
*   **Side Player Cards:** Shifted **UP** 10% (`sceneH * 0.10`).
*   **Universal Discard Lift:** All discards moved **UP** an extra 3%.

### Components
*   **Side Action Buttons:**
    *   **Height:** `(RackVisualHeight / 2) * 1.45` (~45% Larger than half-rack).
    *   **Position:** Split Left (Seri/Çift) and Right (Aç).
*   **Deck & Indicator:**
    *   **Gap:** **5px** (Fixed).
*   **Fonts:**
    *   **Labels:** **38px** (Tek/Çift).
    *   **Buttons:** **34px** (Topla/İşle).

---

## 3. PC Layout (Width > 1024px)
*Target Devices: Desktop, Laptop*

### Scaling & Margins
*   **Grid Scale:** Standard (No extra scaling).
*   **Side Margins:** 250px (Standard).
*   **Discard Area Margin:** **5%** of Screen Width (`sceneW * 0.05`).

### Positioning
*   **User Card Gap:** **6%** of Screen Height (`sceneH * 0.06`).
*   **Indicator Tile:** Shifted **UP** 3% (`sceneH * 0.03`).
*   **Top Discards:** Shifted **UP** 5%.
*   **Bottom Discards:** Shifted **UP** **10%** (5% Base + 5% Extra).
*   **Universal Discard Lift:** All discards moved **UP** an extra 3%.

### Components
*   **Side Action Buttons:** Standard Height (`RackVisualHeight / 2`).
*   **Deck & Indicator:**
    *   **Gap:** **5px** (Fixed).
*   **Fonts:**
    *   **Labels:** **38px**.
    *   **Buttons:** **34px**.

## 4. General Settings
*   **Background Color:** `#0f172a` (Slate 900).
*   **Card Background:** `#1e293b` (Slate 800) with `#334155` Stroke.
*   **Text Fonts:** "Segoe UI, system-ui, sans-serif".
*   **Button Colors:**
    *   **Taşları İşle:** `#0f766e` (Teal).
    *   **Geri Topla:** `#64748b` (Slate).
