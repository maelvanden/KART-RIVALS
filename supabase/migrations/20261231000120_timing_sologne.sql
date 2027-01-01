-- Kart Rivals : Sologne Karting (Salbris) devient un circuit compatible avec la synchronisation Apex Timing.
-- Identifiant de centre (34) relevé dans l'adresse de sa page de connexion Apex (`login.php?center=34`).
-- Ne remplace pas un réglage déjà fait dans Admin → Synchronisation des chronos.
update public.tracks set timing_provider = 'apex', timing_external_id = '34'
 where lower(name) = 'sologne karting – circuit de salbris' and city = 'Salbris' and timing_provider is null
   and not exists (select 1 from public.tracks t where t.timing_provider = 'apex' and t.timing_external_id = '34');
