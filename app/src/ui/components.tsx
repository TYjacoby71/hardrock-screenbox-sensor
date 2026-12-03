import { router, type Href } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type KeyboardTypeOptions, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './theme';

// ---- Screen frame ----

/** Opens a machine with its setup form on top, so leaving the form lands on the machine. */
export function openMachineSetup(machineId: string) {
  router.push(`/machine/${machineId}`);
  router.push(`/machine/${machineId}/setup`);
}

/** Back to wherever the user came from. */
export function goBack(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** Up to a named screen: back to it if it is underneath, otherwise open it in place of this one. */
export function goUp(href: Href) {
  router.dismissTo(href);
}

interface ScreenProps {
  /**
   * Text and target of the "‹ Back" link. Leave out on the home screen.
   * The link always lands on the screen it names, unless `history` is set,
   * which returns to wherever the user came from.
   */
  back?: { label: string; href: Href; history?: boolean };
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  headerBelow?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function Screen({ back, title, subtitle, headerRight, headerBelow, footer, children }: ScreenProps) {
  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.header, !back && s.headerHome]}>
          {back && (
            <Pressable onPress={() => (back.history ? goBack(back.href) : goUp(back.href))} style={s.backLink} accessibilityRole="link" accessibilityLabel={`Back to ${back.label}`}>
              <Text style={s.backText}>‹ {back.label}</Text>
            </Pressable>
          )}
          <View style={s.headerRow}>
            <Text style={s.title} accessibilityRole="header">{title}</Text>
            {headerRight}
          </View>
          {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
          {headerBelow}
        </View>
        <ScrollView style={s.flex} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        {footer}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ---- Text and boxes ----

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: string }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.section} accessibilityRole="header">{children}</Text>
      {!!right && <Text style={s.small}>{right}</Text>}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Info({ children }: { children: React.ReactNode }) {
  return <View style={s.info}><Text style={s.infoText}>{children}</Text></View>;
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <View style={s.notice}><Text style={s.noticeText}>{children}</Text></View>;
}

export function Small({ children, style, center }: { children: React.ReactNode; style?: StyleProp<TextStyle>; center?: boolean }) {
  return <Text style={[s.small, center && { textAlign: 'center' }, style]}>{children}</Text>;
}

// ---- Buttons ----

type ButtonKind = 'primary' | 'outline' | 'dashed' | 'small' | 'link';

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Second line under the label, on a primary button. */
  detail?: string;
  tall?: boolean;
  /** Smaller text and padding, for three buttons in a row. */
  compact?: boolean;
}

export function Button({ label, onPress, kind = 'outline', disabled, style, detail, tall, compact }: ButtonProps) {
  const box = { primary: s.btnPrimary, outline: s.btnOutline, dashed: s.btnDashed, small: s.btnSmall, link: s.btnLink }[kind];
  const text = { primary: s.btnPrimaryText, outline: s.btnOutlineText, dashed: s.btnOutlineText, small: s.btnSmallText, link: s.btnLinkText }[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [box, tall && { minHeight: 56 }, compact && { paddingHorizontal: 4 }, detail ? { alignItems: 'flex-start' } : null, pressed && { opacity: 0.75 }, disabled && { opacity: 0.45 }, style]}
    >
      <Text style={[text, tall && { fontSize: 16 }, compact && { fontSize: 14 }]} numberOfLines={compact ? 1 : undefined}>{label}</Text>
      {!!detail && <Text style={s.btnDetail}>{detail}</Text>}
    </Pressable>
  );
}

/** A list row that opens something: title, grey line, optional third line, chevron. */
export function LinkRow({ title, line, extra, extraColor, onPress, onLongPress, last = true }: {
  title: string; line?: string; extra?: string; extraColor?: string; onPress: () => void; onLongPress?: () => void; last?: boolean;
}) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="link" style={({ pressed }) => [s.linkRow, !last && s.rowDivider, pressed && { backgroundColor: colors.bg }]}>
      <View style={s.flex}>
        <Text style={s.rowTitle}>{title}</Text>
        {!!line && <Text style={s.small}>{line}</Text>}
        {!!extra && <Text style={[s.small, { fontWeight: '600', color: extraColor ?? colors.text }]}>{extra}</Text>}
      </View>
      <Text style={s.chevron} accessibilityElementsHidden importantForAccessibility="no">›</Text>
    </Pressable>
  );
}

// ---- Inputs ----

interface FieldProps {
  label: string;
  value: string;
  /** Called a moment after typing stops, and when the box is left. */
  onSave: (text: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  /** Shows the box in amber while it is empty. */
  required?: boolean;
  multiline?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A text box that saves by itself. There is no Save button to forget. */
export function Field({ label, value, onSave, placeholder, keyboardType, required, multiline, style }: FieldProps) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ text: value, saved: value, onSave });
  latest.current.onSave = onSave;

  // Follow outside changes (for example a units switch) while the box is not being typed in.
  useEffect(() => {
    if (!focused.current && value !== latest.current.saved) {
      latest.current.saved = value;
      latest.current.text = value;
      setText(value);
    }
  }, [value]);

  const flush = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const l = latest.current;
    if (l.text !== l.saved) { l.saved = l.text; l.onSave(l.text); }
  };
  // Save anything still pending when the screen closes.
  useEffect(() => flush, []);

  return (
    <View style={[s.field, style]}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={[s.input, multiline && s.inputMulti, required && !text.trim() && s.inputMissing]}
        value={text}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboardType}
        multiline={multiline}
        accessibilityLabel={label}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; flush(); }}
        onChangeText={(t) => {
          setText(t);
          latest.current.text = t;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(flush, 500);
        }}
      />
    </View>
  );
}

export interface Option<T> { value: T; label: string }

/** A drop-down: shows the current choice, opens a list to pick from. */
export function Select<T extends string | number>({ label, value, options, onChange, placeholder = 'Not set', style, clearable = true }: {
  label: string; value: T | null; options: Option<T>[]; onChange: (v: T | null) => void; placeholder?: string; style?: StyleProp<ViewStyle>; clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={[s.field, style]}>
      <Text style={s.label}>{label}</Text>
      <Pressable style={[s.input, s.select]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}>
        <Text style={[s.selectText, !current && { color: colors.muted }]} numberOfLines={1}>{current?.label ?? placeholder}</Text>
        <Text style={s.selectArrow}>▾</Text>
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.map((o) => (
          <Pressable key={String(o.value)} style={s.sheetRow} onPress={() => { onChange(o.value); setOpen(false); }} accessibilityRole="button">
            <Text style={[s.sheetRowText, o.value === value && { fontWeight: '700', color: colors.blue }]}>{o.label}</Text>
          </Pressable>
        ))}
        {clearable && value != null && (
          <Pressable style={s.sheetRow} onPress={() => { onChange(null); setOpen(false); }} accessibilityRole="button">
            <Text style={[s.sheetRowText, { color: colors.muted }]}>Clear</Text>
          </Pressable>
        )}
      </Sheet>
    </View>
  );
}

/** Two fields side by side. */
export function Pair({ children }: { children: React.ReactNode }) {
  return <View style={s.pair}>{React.Children.map(children, (c) => <View style={s.flex}>{c}</View>)}</View>;
}

// ---- Dialogs ----

/** A panel that slides up from the bottom. */
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          <Button label="Cancel" onPress={onClose} style={{ marginTop: 12 }} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface MenuItem { label: string; onPress: () => void; danger?: boolean }

export function Menu({ visible, title, items, onClose }: { visible: boolean; title: string; items: MenuItem[]; onClose: () => void }) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {items.map((item) => (
        <Pressable key={item.label} style={s.sheetRow} onPress={() => { onClose(); item.onPress(); }} accessibilityRole="button">
          <Text style={[s.sheetRowText, item.danger && { color: colors.amber, fontWeight: '600' }]}>{item.label}</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

/** Asks for one or two lines of text, for adding or renaming something. */
export function Prompt({ visible, title, label, initial = '', secondLabel, secondInitial = '', confirmLabel = 'Save', onSubmit, onClose }: {
  visible: boolean; title: string; label: string; initial?: string; secondLabel?: string; secondInitial?: string;
  confirmLabel?: string; onSubmit: (text: string, second: string) => void; onClose: () => void;
}) {
  const [text, setText] = useState(initial);
  const [second, setSecond] = useState(secondInitial);
  useEffect(() => { if (visible) { setText(initial); setSecond(secondInitial); } }, [visible, initial, secondInitial]);
  const submit = () => { if (text.trim()) { onSubmit(text.trim(), second.trim()); onClose(); } };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
          <Text style={s.label}>{label}</Text>
          <TextInput style={[s.input, { marginTop: 6 }]} value={text} onChangeText={setText} autoFocus accessibilityLabel={label} onSubmitEditing={secondLabel ? undefined : submit} returnKeyType="done" />
          {!!secondLabel && (
            <>
              <Text style={[s.label, { marginTop: 12 }]}>{secondLabel}</Text>
              <TextInput style={[s.input, { marginTop: 6 }]} value={second} onChangeText={setSecond} accessibilityLabel={secondLabel} onSubmitEditing={submit} returnKeyType="done" />
            </>
          )}
          <View style={[s.pair, { marginTop: 16 }]}>
            <View style={s.flex}><Button label="Cancel" onPress={onClose} /></View>
            <View style={s.flex}><Button label={confirmLabel} kind="primary" onPress={submit} disabled={!text.trim()} /></View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Confirm({ visible, title, message, confirmLabel, onConfirm, onClose }: {
  visible: boolean; title: string; message: string; confirmLabel: string; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={s.sheet}>
        <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
        <Text style={s.body15}>{message}</Text>
        <View style={[s.pair, { marginTop: 16 }]}>
          <View style={s.flex}><Button label="Cancel" onPress={onClose} /></View>
          <View style={s.flex}><Button label={confirmLabel} kind="primary" onPress={() => { onClose(); onConfirm(); }} /></View>
        </View>
      </View>
    </Modal>
  );
}

export const s = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: colors.card },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 4 },
  headerHome: { paddingTop: 20, paddingBottom: 20 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  backLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { fontSize: 14, color: colors.blue },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, flexShrink: 1 },
  subtitle: { fontSize: 13, lineHeight: 19, color: colors.muted },
  body: { paddingHorizontal: 20, paddingVertical: 16, gap: 12, backgroundColor: colors.bg, flexGrow: 1 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  section: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.8 },
  small: { fontSize: 13, lineHeight: 18, color: colors.muted },
  body15: { fontSize: 15, lineHeight: 21, color: colors.text },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10 },
  info: { paddingVertical: 12, paddingHorizontal: 16, backgroundColor: colors.blueTint, borderRadius: 10 },
  infoText: { fontSize: 13, lineHeight: 19, color: colors.text },
  notice: { paddingVertical: 10, paddingHorizontal: 12, backgroundColor: colors.amberBg, borderRadius: 8 },
  noticeText: { fontSize: 13, lineHeight: 19, color: colors.amberText },
  btnPrimary: { minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', gap: 2 },
  btnPrimaryText: { fontSize: 15, fontWeight: '600', color: colors.white, textAlign: 'center' },
  btnDetail: { fontSize: 13, color: colors.white },
  btnOutline: { minHeight: 48, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  btnOutlineText: { fontSize: 15, fontWeight: '600', color: colors.text, textAlign: 'center' },
  btnDashed: { minHeight: 48, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  btnSmallText: { fontSize: 14, color: colors.text },
  btnLink: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' },
  btnLinkText: { fontSize: 14, fontWeight: '600', color: colors.blue },
  linkRow: { minHeight: 64, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowTitle: { fontSize: 16, fontWeight: '600', color: colors.text, marginBottom: 2 },
  chevron: { fontSize: 20, color: colors.muted },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 8, fontSize: 15, backgroundColor: colors.card, color: colors.text },
  inputMulti: { minHeight: 72, paddingVertical: 10, textAlignVertical: 'top' },
  inputMissing: { borderColor: colors.amber, borderWidth: 2 },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { fontSize: 15, color: colors.text, flexShrink: 1 },
  selectArrow: { fontSize: 14, color: colors.muted, marginLeft: 8 },
  pair: { flexDirection: 'row', gap: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(22,24,29,0.45)' },
  sheet: { backgroundColor: colors.card, padding: 20, paddingBottom: 28, borderTopLeftRadius: 16, borderTopRightRadius: 16, marginTop: -16 },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 12 },
  sheetRow: { minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  sheetRowText: { fontSize: 16, color: colors.text },
});
