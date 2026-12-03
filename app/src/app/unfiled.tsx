import { router } from 'expo-router';
import React from 'react';
import { LOCATIONS, evaluate, summaryLine } from '@/analysis';
import { statusColor } from '@/report/build';
import { listUnfiledTests, testRules, useStored } from '@/storage';
import { Card, Info, LinkRow, Screen, Small } from '@/ui/components';
import { formatDate } from '@/ui/theme';

export default function Unfiled() {
  const tests = useStored(listUnfiledTests, []).data;
  return (
    <Screen back={{ label: 'Companies', href: '/' }} title="Unfiled quick tests" subtitle="Tests waiting to be moved to a machine">
      {tests && tests.length === 0 && <Small>No unfiled tests. A quick test started from the home screen appears here until it is filed under a machine.</Small>}
      {(tests ?? []).length > 0 && (
        <Card>
          {tests!.map((t, i) => {
            const done = LOCATIONS.filter((k) => t.corners[k]).length;
            const e = evaluate(t.corners, testRules(t.test, null).limits);
            return (
              <LinkRow
                key={t.test.id}
                title={t.test.name}
                line={`${formatDate(t.test.createdAt)} · ${done} of 4 locations`}
                extra={done ? summaryLine(e) : undefined}
                extraColor={statusColor(e)}
                last={i === tests!.length - 1}
                onPress={() => router.push(`/test/${t.test.id}`)}
              />
            );
          })}
        </Card>
      )}
      <Info>Open a test and choose "File under a machine" to move it. Its readings and report move with it.</Info>
    </Screen>
  );
}
