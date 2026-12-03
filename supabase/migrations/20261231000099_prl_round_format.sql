-- Kart Rivals : manches PRL structurées (jeu, classe, format de course et de qualifs).
--   - game         : jeu de la manche (liste : F1 25, Assetto Corsa, Le Mans Ultimate… ou texte libre).
--   - race_format  : 'laps:N' (nombre de tours) ou 'pct:N' (pourcentage de distance, F1).
--   - quali_format : 'min:N' (durée), ou pour la F1 'f1-q123' (Q1 18 / Q2 15 / Q3 12 min),
--                    'f1-long' (qualifications de 18 à 20 minutes), 'f1-1lap' (un tour).
-- L'ancienne colonne « format » (texte libre) reste lue pour les manches déjà créées.

alter table public.prl_rounds
  add column if not exists game         text check (char_length(game) <= 60),
  add column if not exists race_format  text check (race_format  ~ '^(laps|pct):[0-9]{1,3}$'),
  add column if not exists quali_format text check (quali_format ~ '^(min:[0-9]{1,3}|f1-q123|f1-long|f1-1lap)$');
