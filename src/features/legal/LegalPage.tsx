import type { ReactNode } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from '@/shared/components/Text';
import { LEGAL_UPDATED, OPERATOR } from './operator';

export type Section = [title: string, body: string | string[]];

/** The legal pages' one layout: title, date, sections of plain paragraphs, then who runs fracX. */
export function LegalPage({ title, intro, sections, children }: { title: string; intro?: string; sections: Section[]; children?: ReactNode }) {
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-2xl px-5 py-6 pb-16">
      <Text accessibilityRole="header" className="text-[28px] font-semibold tracking-tight text-ink">{title}</Text>
      <Text className="mt-1 text-sm text-muted">fracX, updated {LEGAL_UPDATED}</Text>
      {!!intro && <Text className="mt-4 text-[15px] leading-6 text-muted">{intro}</Text>}
      {sections.map(([t, body]) => (
        <View key={t} className="mt-7">
          <Text accessibilityRole="header" className="text-[17px] font-semibold text-ink">{t}</Text>
          {(Array.isArray(body) ? body : [body]).map((p) => <Text key={p} className="mt-2 text-[15px] leading-6 text-muted">{p}</Text>)}
        </View>
      ))}
      {children}
      <LegalFooter />
    </ScrollView>
  );
}

/** Who runs fracX and the other legal pages: the bottom of every legal page. */
export function LegalFooter() {
  const links: [string, string][] = [['About', '/about'], ['Contact', '/contact'], ['Terms', '/terms'], ['Privacy policy', '/privacy']];
  return (
    <View className="mt-12 border-t border-line pt-6">
      <Text className="text-sm font-medium text-ink">fracX is run by {OPERATOR.name}</Text>
      <Text className="mt-1 text-sm text-muted">{OPERATOR.address}</Text>
      <Text className="mt-1 text-sm text-brand" accessibilityRole="link" onPress={() => Linking.openURL(`mailto:${OPERATOR.email}`)}>{OPERATOR.email}</Text>
      <View className="mt-4 flex-row flex-wrap gap-x-5 gap-y-2">
        {links.map(([label, href]) => (
          <Text key={href} className="min-h-11 py-3 text-sm text-muted" accessibilityRole="link" onPress={() => router.push(href as never)}>{label}</Text>
        ))}
      </View>
    </View>
  );
}
