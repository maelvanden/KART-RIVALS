import { StyleSheet, View } from 'react-native';

import { Select } from '@/components/ui/select';
import { spacing } from '@/theme';

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = [0, 15, 30, 45];
const DAYS_AHEAD = 60;

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Date de départ proposée pour une nouvelle manche : demain à 21 h. */
export function defaultRoundStart(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(21, 0, 0, 0);
  return d;
}

/** Aujourd'hui + 60 jours ; la date déjà choisie est ajoutée en tête si elle sort de cette plage (manche passée). */
function dayOptions(selected: Date) {
  const today = startOfDay(new Date());
  const days = Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return d;
  });
  const sel = startOfDay(selected);
  if (!days.some((d) => key(d) === key(sel))) days.unshift(sel);
  return days.map((d) => {
    const diff = Math.round((d.getTime() - today.getTime()) / 86_400_000);
    const label =
      diff === 0
        ? 'Aujourd’hui'
        : diff === 1
          ? 'Demain'
          : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    return { value: key(d), label, date: d };
  });
}

type Props = { value: Date; onChange: (d: Date) => void };

/** Choix de la date et de l'heure : trois menus déroulants sur une ligne (jour, heure, minutes par quarts d'heure). */
export function DateTimeField({ value, onChange }: Props) {
  const days = dayOptions(value);
  const pick = (patch: { day?: Date; hour?: number; minute?: number }) => {
    const d = new Date(patch.day ?? value);
    if (patch.day) d.setHours(value.getHours(), value.getMinutes(), 0, 0);
    if (patch.hour !== undefined) d.setHours(patch.hour);
    if (patch.minute !== undefined) d.setMinutes(patch.minute);
    d.setSeconds(0, 0);
    onChange(d);
  };
  // Une heure déjà enregistrée peut ne pas tomber sur un quart d'heure : on l'affiche quand même.
  const minutes = MINUTES.includes(value.getMinutes()) ? MINUTES : [...MINUTES, value.getMinutes()].sort((a, b) => a - b);

  return (
    <View style={styles.row}>
      <View style={styles.day}>
        <Select
          label="Jour"
          options={days.map((d) => ({ value: d.value, label: d.label }))}
          value={key(value)}
          onChange={(k) => pick({ day: days.find((d) => d.value === k)?.date })}
        />
      </View>
      <View style={styles.small}>
        <Select
          label="Heure"
          options={HOURS.map((h) => ({ value: h, label: `${h} h` }))}
          value={value.getHours()}
          onChange={(hour) => pick({ hour })}
        />
      </View>
      <View style={styles.small}>
        <Select
          label="Min"
          options={minutes.map((m) => ({ value: m, label: `:${String(m).padStart(2, '0')}` }))}
          value={value.getMinutes()}
          onChange={(minute) => pick({ minute })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  day: { flex: 2 },
  small: { flex: 1 },
});
