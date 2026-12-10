-- Minikasse: a ~4 kg Christmas box for customers without freezer space for a full box.
-- Same flow as the other boxes: 50 % deposit, ribbe choice at checkout, same discounts
-- and friend-share credit (all percentage based, so they scale to the lower price).
-- It is hidden from the box pickers and reached through /minikasse.

ALTER TABLE mangalitsa_box_presets
  DROP CONSTRAINT IF EXISTS mangalitsa_box_presets_target_weight_kg_check;
ALTER TABLE mangalitsa_box_presets
  ADD CONSTRAINT mangalitsa_box_presets_target_weight_kg_check
  CHECK (target_weight_kg IN (4, 8, 9, 10, 12));

INSERT INTO mangalitsa_box_presets (
  slug, name_no, name_en, short_pitch_no, short_pitch_en,
  description_no, description_en, target_weight_kg, price_nok,
  display_order, is_premium, scarcity_message_no, scarcity_message_en, active
) VALUES (
  'minikasse', 'Minikasse', 'Mini Box',
  'Julemiddagen i en liten kasse', 'Christmas dinner in a small box',
  'Ribbe, medisterpølser, nakkekam og kjøttdeig. Ca. 4 kg, for deg som ikke har plass til en hel kasse i fryseren.',
  'Pork belly, medister sausages, neck collar and ground pork. About 4 kg, for when the freezer has no room for a full box.',
  4, 2000, 99, false, NULL, NULL, true
)
ON CONFLICT (slug) DO UPDATE SET
  name_no = EXCLUDED.name_no,
  name_en = EXCLUDED.name_en,
  short_pitch_no = EXCLUDED.short_pitch_no,
  short_pitch_en = EXCLUDED.short_pitch_en,
  description_no = EXCLUDED.description_no,
  description_en = EXCLUDED.description_en,
  target_weight_kg = EXCLUDED.target_weight_kg,
  price_nok = EXCLUDED.price_nok,
  display_order = EXCLUDED.display_order,
  is_premium = EXCLUDED.is_premium,
  scarcity_message_no = NULL,
  scarcity_message_en = NULL,
  active = true,
  updated_at = NOW();

INSERT INTO mangalitsa_preset_cuts (
  preset_id, cut_id, target_weight_kg, quantity, quantity_unit_no, quantity_unit_en, display_order, is_hero
)
SELECT p.id, c.id, v.target_weight_kg, 1, NULL, NULL, v.display_order, v.is_hero
FROM (
  VALUES
    ('ribbevalg', 1.50::numeric, 1, true),
    ('medisterpolser', 0.75::numeric, 2, true),
    ('nakkekam-coppa', 0.75::numeric, 3, false),
    ('kjottdeig-grov', 1.00::numeric, 4, false)
) AS v(cut_slug, target_weight_kg, display_order, is_hero)
JOIN mangalitsa_box_presets p ON p.slug = 'minikasse'
JOIN cuts_catalog c ON c.slug = v.cut_slug
ON CONFLICT (preset_id, cut_id) DO UPDATE SET
  target_weight_kg = EXCLUDED.target_weight_kg,
  display_order = EXCLUDED.display_order,
  is_hero = EXCLUDED.is_hero;

-- Codes that already cover the Christmas box (customer discount, friend codes,
-- remainder rebates) cover the minikasse too.
UPDATE rebate_codes
SET applicable_to = array_append(applicable_to, 'minikasse')
WHERE 'julespesial' = ANY(applicable_to)
  AND NOT ('minikasse' = ANY(applicable_to));

-- Production still runs the weight-only validate_rebate_code (no p_preset_slug),
-- so those codes also need the legacy '4kg' tag to match the minikasse.
UPDATE rebate_codes
SET applicable_to = array_append(applicable_to, '4kg')
WHERE 'minikasse' = ANY(applicable_to)
  AND NOT ('4kg' = ANY(applicable_to));
