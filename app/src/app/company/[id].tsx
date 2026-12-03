import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  addArea, addSite, deleteCompany, deleteSite, getCompany, listSites, renameCompany, renameSite, useStored, type SiteWithAreas,
} from '@/storage';
import { Button, Card, Confirm, Info, LinkRow, Menu, Prompt, Screen, SectionTitle, Small, s } from '@/ui/components';
import { colors, formatDate, plural } from '@/ui/theme';

type Dialog =
  | { kind: 'companyMenu' } | { kind: 'renameCompany' } | { kind: 'deleteCompany' }
  | { kind: 'addSite' } | { kind: 'siteMenu'; site: SiteWithAreas } | { kind: 'renameSite'; site: SiteWithAreas }
  | { kind: 'deleteSite'; site: SiteWithAreas } | { kind: 'addArea'; site: SiteWithAreas } | null;

export default function CompanyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const company = useStored(() => getCompany(id), [id]).data;
  const sites = useStored(() => listSites(id), [id]).data;
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const site = dialog && 'site' in dialog ? dialog.site : null;

  return (
    <Screen
      back={{ label: 'Companies', href: '/' }}
      title={company?.name ?? ''}
      subtitle="Company › Site › Area › Machine"
      headerRight={<Button kind="small" label="Edit" onPress={() => setDialog({ kind: 'companyMenu' })} />}
    >
      {(sites ?? []).map((st) => (
        <React.Fragment key={st.id}>
          <SectionTitle>Site</SectionTitle>
          <Card>
            <Pressable onPress={() => setDialog({ kind: 'siteMenu', site: st })} accessibilityRole="button" accessibilityLabel={`${st.name}, site options`}
              style={[{ paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, s.rowDivider]}>
              <Text style={{ fontSize: 17, fontWeight: '600', color: colors.text, flexShrink: 1 }}>{st.name}</Text>
              <Small>{plural(st.areas.length, 'area')} · Edit</Small>
            </Pressable>
            {st.areas.map((a) => (
              <LinkRow
                key={a.id}
                title={a.name}
                line={[a.description, plural(a.machines, 'machine'), a.lastTestAt ? `last test ${formatDate(a.lastTestAt)}` : null].filter(Boolean).join(' · ')}
                last={false}
                onPress={() => router.push(`/area/${a.id}`)}
              />
            ))}
            <Button kind="link" label={`Add area to ${st.name}`} onPress={() => setDialog({ kind: 'addArea', site: st })} style={{ minHeight: 48, alignItems: 'flex-start' }} />
          </Card>
        </React.Fragment>
      ))}
      {sites && sites.length === 0 && <Small>No sites yet. Add the first site, then its areas.</Small>}
      <Button kind="dashed" label="Add site" onPress={() => setDialog({ kind: 'addSite' })} />
      <Info>A company holds sites. A site holds areas. An area holds the machines that sit together, so three boxes side by side live in one area.</Info>
      <View />

      <Menu visible={dialog?.kind === 'companyMenu'} title={company?.name ?? ''} onClose={close} items={[
        { label: 'Rename company', onPress: () => setDialog({ kind: 'renameCompany' }) },
        { label: 'Delete company', danger: true, onPress: () => setDialog({ kind: 'deleteCompany' }) },
      ]} />
      <Prompt visible={dialog?.kind === 'renameCompany'} title="Rename company" label="Company name" initial={company?.name} onClose={close} onSubmit={(name) => renameCompany(id, name)} />
      <Confirm visible={dialog?.kind === 'deleteCompany'} title="Delete this company?" confirmLabel="Delete"
        message={`${company?.name ?? 'This company'} and all its sites, areas, machines and reports will be removed from this device. This cannot be undone.`}
        onClose={close} onConfirm={async () => { await deleteCompany(id); router.replace('/'); }} />

      <Prompt visible={dialog?.kind === 'addSite'} title="Add site" label="Site name" confirmLabel="Add" onClose={close} onSubmit={(name) => addSite(id, name)} />
      <Menu visible={dialog?.kind === 'siteMenu'} title={site?.name ?? ''} onClose={close} items={[
        { label: 'Rename site', onPress: () => site && setDialog({ kind: 'renameSite', site }) },
        { label: 'Delete site', danger: true, onPress: () => site && setDialog({ kind: 'deleteSite', site }) },
      ]} />
      <Prompt visible={dialog?.kind === 'renameSite'} title="Rename site" label="Site name" initial={site?.name} onClose={close} onSubmit={(name) => site && renameSite(site.id, name)} />
      <Confirm visible={dialog?.kind === 'deleteSite'} title="Delete this site?" confirmLabel="Delete"
        message={`${site?.name ?? 'This site'} and all its areas, machines and reports will be removed from this device. This cannot be undone.`}
        onClose={close} onConfirm={() => site && deleteSite(site.id)} />
      <Prompt visible={dialog?.kind === 'addArea'} title={`Add area to ${site?.name ?? ''}`} label="Area name" secondLabel="What is in it (optional)" confirmLabel="Add"
        onClose={close} onSubmit={async (name, description) => { if (site) router.push(`/area/${await addArea(site.id, name, description)}`); }} />
    </Screen>
  );
}
