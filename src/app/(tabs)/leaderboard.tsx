import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { PilotRow } from '@/components/pilot-row';
import { Chips } from '@/components/ui/chips';
import { Segmented } from '@/components/ui/segmented';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/features/auth/auth-provider';
import { useCurrentSeason, useLeaderboard, usePilotStandings, useSeasonLeaderboard, type LeaderboardScope } from '@/features/leaderboard/api';
import { seasonHeadline } from '@/features/leaderboard/season';
import { StandingsCard } from '@/features/leaderboard/components/standings-card';
import { TimeAttackBoard } from '@/features/leaderboard/components/time-attack-board';
import { useApproxLocation } from '@/features/nearby/api';
import { useMyProfile } from '@/features/profile/api';
import { useTimeAttackEnabled } from '@/features/settings/app-settings';
import { DEPARTMENT_NAMES, REGIONS, ofDepartment, ofRegion, regionOfDepartment } from '@/lib/regions';
import { colors } from '@/theme';

const podium = ['#FFC83D', '#C0C7D1', '#CD7F32'];

type Tab = 'department' | 'region' | 'local' | 'global';
/** ELO (classement des duels) ou Time Attack (chronos certifiés, circuit par circuit). */
type Mode = 'elo' | 'season' | 'time_attack';

export default function LeaderboardScreen() {
  const { userId } = useAuth();
  const timeAttackEnabled = useTimeAttackEnabled();
  const [chosenMode, setMode] = useState<Mode>('elo');
  // Time Attack mis en pause par un admin : on revient au classement ELO.
  const mode: Mode = timeAttackEnabled || chosenMode !== 'time_attack' ? chosenMode : 'elo';
  const [tab, setTab] = useState<Tab>('global');
  const profile = useMyProfile();
  const queryClient = useQueryClient();
  // Région / département consultés : null = ceux du pilote connecté.
  const [region, setRegion] = useState<string | null>(null);
  const [department, setDepartment] = useState<string | null>(null);
  const location = useApproxLocation();
  const standings = usePilotStandings(userId);
  const mine = standings.data;

  const shownRegion = region ?? mine?.region ?? null;
  const shownDepartment = department ?? mine?.department ?? null;
  // Départements proposés : ceux de la région du département affiché (ou de la mienne).
  const departmentRegion = regionOfDepartment(shownDepartment) ?? mine?.region ?? null;
  const departments = REGIONS.find((r) => r.name === departmentRegion)?.departments ?? [];

  const scope: LeaderboardScope | null =
    tab === 'global'
      ? { kind: 'global' }
      : tab === 'local'
        ? location.data
          ? { kind: 'local', ...location.data }
          : null
        : tab === 'region'
          ? shownRegion
            ? { kind: 'region', code: shownRegion }
            : null
          : shownDepartment
            ? { kind: 'department', code: shownDepartment }
            : null;
  const board = useLeaderboard(mode === 'elo' ? scope : null);
  const season = useCurrentSeason();
  const seasonBoard = useSeasonLeaderboard();

  const title =
    tab === 'region' && shownRegion
      ? `Classement ${ofRegion(shownRegion)}`
      : tab === 'department' && shownDepartment
        ? `Classement ${ofDepartment(shownDepartment)}`
        : null;

  return (
    <Screen
      subtitle="Championnat"
      title="Classement"
      refreshing={mode === 'season' ? seasonBoard.isRefetching : board.isRefetching}
      onRefresh={() => {
        if (mode === 'time_attack') {
          queryClient.invalidateQueries({ queryKey: ['time-attack'] });
          return;
        }
        if (mode === 'season') {
          seasonBoard.refetch();
          return;
        }
        board.refetch();
        standings.refetch();
      }}>
      <Segmented
        options={[
          { value: 'elo', label: 'ELO' },
          { value: 'season', label: 'Saison' },
          ...(timeAttackEnabled ? [{ value: 'time_attack' as const, label: 'Time Attack' }] : []),
        ]}
        value={mode}
        onChange={setMode}
      />

      {mode === 'season' ? (
        <>
          {season.data ? <Text variant="label">{seasonHeadline(season.data.code, season.data.ends_at)}</Text> : null}
          <Text variant="caption">
            Le classement repart de zéro à chaque trimestre : il compte l’ELO gagné pendant la saison (3 matchs minimum). Ton ELO, lui, ne bouge pas.
          </Text>
          {seasonBoard.isLoading ? <Loading /> : null}
          {seasonBoard.error ? <ErrorState error={seasonBoard.error} /> : null}
          {seasonBoard.data?.length === 0 ? (
            <EmptyState title="Saison ouverte" message="Joue 3 matchs validés pour entrer au classement de la saison." />
          ) : null}
          {seasonBoard.data?.map((entry) => (
            <PilotRow
              key={entry.id}
              pilotId={entry.id}
              username={entry.username}
              avatarUrl={entry.avatar_url}
              rank={entry.rank}
              elo={entry.elo}
              subtitle={`${entry.season_elo >= 0 ? '+' : ''}${entry.season_elo} ELO · ${entry.season_matches} matchs`}
              highlighted={entry.id === userId}
              leading={
                <Text style={[styles.position, { color: podium[entry.position - 1] ?? colors.textMuted }]}>
                  {entry.position}
                </Text>
              }
            />
          ))}
        </>
      ) : mode === 'time_attack' ? (
        <TimeAttackBoard myId={userId} homeTrackId={profile.data?.home_track_id ?? null} />
      ) : (
        <>
          {userId ? (
            <StandingsCard
              pilotId={userId}
              isMe
              active={tab === 'local' ? undefined : tab}
              onSelect={(s) => {
                setTab(s);
                setRegion(null);
                setDepartment(null);
              }}
            />
          ) : null}

          <Segmented
            options={[
              { value: 'department', label: 'Dépt' },
              { value: 'region', label: 'Région' },
              { value: 'local', label: '50 km' },
              { value: 'global', label: 'France' },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'region' ? (
            <Chips
              options={[...REGIONS]
                .sort((a, b) => Number(b.name === mine?.region) - Number(a.name === mine?.region))
                .map((r) => ({ value: r.name, label: r.name === mine?.region ? `${r.name} · moi` : r.name }))}
              value={shownRegion}
              onChange={setRegion}
            />
          ) : null}
          {tab === 'department' && departments.length > 0 ? (
            <Chips
              options={departments.map((d) => ({
                value: d,
                label: `${DEPARTMENT_NAMES[d] ?? d}${d === mine?.department ? ' · moi' : ''}`,
              }))}
              value={shownDepartment}
              onChange={setDepartment}
            />
          ) : null}
          {title ? <Text variant="label">{title}</Text> : null}

          {board.isLoading ? <Loading /> : null}
          {board.error ? <ErrorState error={board.error} /> : null}
          {tab === 'local' && location.data === null ? (
            <EmptyState title="Localisation désactivée" message="Active-la pour voir le classement autour de toi." />
          ) : null}
          {(tab === 'region' && !shownRegion) || (tab === 'department' && !shownDepartment) ? (
            <EmptyState
              title="Région inconnue"
              message={
                tab === 'region'
                  ? 'Choisis une région ci-dessus, ou ton circuit favori dans ton profil pour voir la tienne.'
                  : 'Choisis ton circuit favori dans ton profil pour voir le classement de ton département.'
              }
            />
          ) : null}
          {board.data?.length === 0 ? (
            <EmptyState
              title="Classement vide"
              message={tab === 'global' ? 'Valide ton premier match pour y apparaître !' : 'Aucun pilote classé ici pour l’instant : sois le premier !'}
            />
          ) : null}
          {board.data?.map((entry) => (
            <PilotRow
              key={entry.id}
              pilotId={entry.id}
              username={entry.username}
              avatarUrl={entry.avatar_url}
              rank={entry.rank}
              elo={entry.elo}
              subtitle={`${entry.wins} V · ${entry.losses} D`}
              highlighted={entry.id === userId}
              leading={
                <Text style={[styles.position, { color: podium[entry.position - 1] ?? colors.textMuted }]}>
                  {entry.position}
                </Text>
              }
            />
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  position: { width: 28, textAlign: 'center', fontSize: 20, fontWeight: '900', fontStyle: 'italic' },
});
