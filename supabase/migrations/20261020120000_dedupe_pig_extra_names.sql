-- One name per product: pig add-ons take the name of the cut they are the same as,
-- so the box contents and the add-on list never show two names for one product.
-- "Svinekoteletter" is the same product as the box cut "Koteletter med fettkappe" and is relinked.
UPDATE extras_catalog e
SET name_no = c.name_no,
    name_en = c.name_en,
    cut_id  = c.id
FROM (VALUES
  ('koteletter',    'koteletter-fettkappe'),
  ('bogsteik',      'bogstek'),
  ('kjottdeig',     'kjottdeig-grov'),
  ('polser',        'premium-polse'),
  ('medisterpølse', 'medisterpolser')
) AS m(extra_slug, cut_slug)
JOIN cuts_catalog c ON c.slug = m.cut_slug
WHERE e.slug = m.extra_slug;
