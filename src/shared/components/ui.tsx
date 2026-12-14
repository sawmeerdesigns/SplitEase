import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Alert, PanResponder, Platform, Pressable, type TextInputInstance, TextInput, TextInputProps, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Currency, User } from '@/core/types';
import { formatMoney } from '@/core/money/currency';
import { Text } from './Text';
import { Icon } from './icons';
import { FACE, TNUM_FACE } from '@/infrastructure/fonts';
import { haptics } from '@/infrastructure/haptics';
import { KeyboardAwareScrollView, KeyboardStickyView, useKeyboardOpen } from '@/infrastructure/keyboard';
import { cssInterop } from 'nativewind';
import { SPRING, useMotion } from './motion';
import { useColors } from '@/shared/theme';
import { useDesktop } from '../hooks/useDesktop';
import { useHydrated } from '../hooks/useHydrated';

/** Press feedback: the whole control dips slightly while a finger is on it. */
function usePressScale(to: number) {
  const { reduced } = useMotion();
  const s = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return { style, onPressIn: () => s.set(withSpring(reduced ? 1 : to, SPRING)), // reduced motion: no zoom, the pressed colour remains
    onPressOut: () => s.set(withSpring(1, SPRING)) };
}

export const initials = (name: string) =>
  name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

/**
 * `tag` names the avatar for a shared element transition: the same tag on the next screen makes this
 * one grow into it (native only; the web keeps its normal page transition).
 */
export function Avatar({ user, size = 36, tag }: { user?: User; size?: number; tag?: string }) {
  // The uri that failed (expired signed URL, offline, deleted file): initials until a pull brings a new one.
  const [failed, setFailed] = useState<string>();
  const shared = Platform.OS === 'web' ? undefined : tag;
  const c = useColors();
  // Inline styles: NativeWind doesn't style reanimated's animated components
  const frame = { width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: c.canvas };
  if (user?.avatar && user.avatar !== failed) {
    return (
      <Animated.Image
        sharedTransitionTag={shared}
        source={{ uri: user.avatar }}
        onError={() => setFailed(user.avatar)}
        style={[frame, { backgroundColor: c['surface-2'] }]}
        accessibilityLabel={user.name}
      />
    );
  }
  return (
    <Animated.View
      sharedTransitionTag={shared}
      style={[frame, { backgroundColor: user?.color ?? c.line, alignItems: 'center', justifyContent: 'center' }]}
      accessibilityLabel={user?.name}
    >
      {/* includeFontPadding off + explicit line height keeps initials optically centred on Android */}
      <Text style={{ fontSize: Math.max(12, size * 0.36), lineHeight: Math.max(15, size * 0.44), includeFontPadding: false }} className="font-semibold text-white">
        {initials(user?.name ?? '?')}
      </Text>
    </Animated.View>
  );
}

export function AvatarStack({ users, size = 26, max = 4 }: { users: (User | undefined)[]; size?: number; max?: number }) {
  return (
    <View className="flex-row items-center">
      {users.slice(0, max).map((u, i) => (
        <View key={u?.id ?? i} style={{ marginLeft: i ? -size / 3 : 0 }}><Avatar user={u} size={size} /></View>
      ))}
      {users.length > max && <Text className="ml-1 text-[13px] text-muted">+{users.length - max}</Text>}
    </View>
  );
}

/** "You are owed Rs. 2,400" / "You owe Rs. 950" / "Settled up". amount: + = owed to you. */
export function BalanceLabel({ amount, currency, size = 'sm', prefix = 'You' }: { amount: number; currency: Currency; size?: 'sm' | 'lg'; prefix?: string }) {
  const cls = size === 'lg' ? 'text-[17px] font-semibold' : 'text-sm font-medium';
  if (amount === 0) return <Text className={`${cls} text-muted`}>Settled up</Text>;
  const owed = amount > 0;
  const verb = prefix === 'You' ? (owed ? 'are owed' : 'owe') : owed ? 'owes you' : 'you owe';
  return (
    <Text className={`${cls} ${owed ? 'text-owed' : 'text-owe'}`}>
      {prefix === 'You' ? `You ${verb} ` : `${verb[0].toUpperCase()}${verb.slice(1)} `}
      {formatMoney(Math.abs(amount), currency)}
    </Text>
  );
}

export function Card({ children, className = '', onPress }: { children: ReactNode; className?: string; onPress?: () => void }) {
  const cls = `rounded-xl bg-surface p-4 ${className}`;
  const press = usePressScale(0.985);
  return onPress ? (
    // A tappable card opens a page: a link, which (unlike a button) may hold its own buttons and switches on the web
    <Animated.View style={press.style}>
      <Pressable onPress={() => { haptics.select(); onPress(); }} onPressIn={press.onPressIn} onPressOut={press.onPressOut}
        accessibilityRole="link" className={`${cls} active:bg-surface-2`}>{children}</Pressable>
    </Animated.View>
  ) : (
    <View className={cls}>{children}</View>
  );
}

/**
 * Sameer design system buttons, radius 8: filled light = the one primary action on a screen (its "neutral filled",
 * since fracX blue would sit under 4.5:1 with white text); filled dark = secondary. Large 44 px, small 36 px.
 * `pending` swaps the label in place (same size, no spinner) while a request runs, so nothing shifts.
 */
export function Button({ title, onPress, variant = 'primary', disabled, small, icon, pending, done }: {
  title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean; small?: boolean; icon?: string; pending?: string | false;
  /** Pass it (false, then true once saved) on a button that finishes a task: it morphs into a green tick. */
  done?: boolean;
}) {
  const bg = { primary: 'bg-ink', secondary: 'bg-surface-2', danger: 'bg-owe/10', ghost: 'bg-transparent' }[variant];
  const fg = { primary: 'text-canvas', secondary: 'text-ink', danger: 'text-owe', ghost: 'text-brand' }[variant];
  const color = { primary: '#121110', secondary: '#faf9f7', danger: '#e47a73', ghost: '#447acb' }[variant];
  const off = disabled || !!pending || !!done;
  const press = usePressScale(0.97);
  const docked = useContext(Docked);
  const m = useMotion();
  if (done) {
    // The pill draws in to a circle around a tick: the action visibly lands before the screen moves on
    return (
      <Animated.View layout={m.layout} style={{ width: 44, height: 44, alignSelf: 'center' }} accessibilityRole="button" accessibilityState={{ disabled: true }} accessibilityLabel={`${title}, done`}>
        <View className="h-11 w-11 items-center justify-center rounded-full bg-owed">
          <Animated.View entering={m.pop}><Icon name="checkmark" filled size={24} color="#121110" /></Animated.View>
        </View>
      </Animated.View>
    );
  }
  return (
    <Animated.View style={press.style} layout={done === undefined ? undefined : m.layout}>
    <Pressable
      onPress={() => { haptics.tap(); onPress(); }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={off}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: !!pending }}
      className={`flex-row items-center justify-center ${docked ? 'rounded-full' : 'rounded-lg'} ${small ? 'h-9 px-4' : docked ? 'h-12 px-6' : 'h-11 px-6'} ${bg} ${disabled ? 'opacity-40' : pending ? 'opacity-70' : 'active:opacity-80'}`}
    >
      {/* An icon side reads heavier, so it sits a hair closer (the design system's optical padding) */}
      {icon && !pending && <View className="-ml-1 mr-1.5"><Icon name={icon} size={small ? 16 : 18} color={color} /></View>}
      <Text className={`${small ? 'text-sm' : 'text-[15px]'} font-semibold ${fg}`} numberOfLines={1}>{pending || title}</Text>
    </Pressable>
    </Animated.View>
  );
}

export function Pill({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: string }) {
  const m = useMotion();
  return (
    <Pressable
      onPress={() => { haptics.select(); onPress(); }}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      // Selected = blue tint + check + brighter label; not selected = plain surface. Never colour alone, no outline.
      className={`mr-2 h-9 flex-row items-center rounded-lg px-3 ${active ? 'bg-brand-soft' : 'bg-surface active:bg-surface-2'}`}
    >
      {/* The check pops in when chosen, so the change reads as a response to the tap */}
      {active ? <Animated.View key="on" entering={m.pop} style={{ marginRight: 6 }}><Icon name="checkmark" size={16} color="#447acb" /></Animated.View>
        : icon ? <View className="mr-1.5"><Icon name={icon} size={16} color="#aaa195" /></View> : null}
      <Text className={`text-sm font-medium ${active ? 'text-ink' : 'text-muted'}`}>{label}</Text>
    </Pressable>
  );
}

/** Validation banner: green when ok, coral with the message otherwise. */
/** A result line: green for done, red for a failure. `note` is neither: something to check, in the page's own grey. */
export function Banner({ ok, text, note }: { ok: boolean; text: string; note?: boolean }) {
  const c = useColors();
  return (
    <View className={`my-2 flex-row items-center rounded-lg px-3 py-2.5 ${note ? 'bg-surface' : ok ? 'bg-owed/10' : 'bg-owe/10'}`}>
      <Icon name={note ? 'information-circle' : ok ? 'checkmark-circle' : 'alert-circle'} size={16} color={note ? c.muted : ok ? '#68b889' : '#e47a73'} />
      <Text className={`ml-2 flex-1 text-sm ${note ? 'text-muted' : ok ? 'text-owed' : 'text-owe'}`}>{text}</Text>
    </View>
  );
}

/**
 * Every text field goes through here. iOS clips TextInput glyphs when the input carries a lineHeight
 * (Tailwind's text-base adds one) or fontVariant, so neither is set: font size only, height does the rest.
 * Focus is tracked in state: NativeWind's focus: variant re-renders the input mid-edit.
 */
const WEIGHT: Record<string, string> = { normal: '400', medium: '500', semibold: '600', bold: '700', extrabold: '800' };
// Number keyboards get the tabular-digit faces, so amounts keep their width as they're typed
const face = (className: string, keyboard?: string) => {
  const w = WEIGHT[/\bfont-(medium|semibold|bold|extrabold)\b/.exec(className)?.[1] ?? 'normal'];
  return (/pad|numeric|number/.test(keyboard ?? '') && TNUM_FACE[w]) || FACE[w];
};

export function Input({ className = '', onFocus, onBlur, ...props }: TextInputProps & { className?: string; ref?: React.Ref<TextInputInstance> }) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput

      onFocus={(e) => { setFocused(true); onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); onBlur?.(e); }}
      className={`${focused ? 'border-brand' : 'border-line'} ${className}`}
      // Bordered fields (the class has `border`) get a soft brand ring on focus; inline inputs inside a search pill don't.
      // Multi-line text starts on the same inset as single-line fields, not flush with the top edge
      // The face follows a weight class on the field (font-semibold → Manrope_600SemiBold), like Text does
      style={{ fontFamily: face(className, props.keyboardType), fontWeight: 'normal', paddingVertical: props.multiline ? 12 : 0, textAlignVertical: props.multiline ? 'top' : 'center', ...(focused && /(^|\s)border(\s|$)/.test(className) ? { boxShadow: '0 0 0 3px rgba(68, 122, 203, 0.25)' } : null) }}
      // Return key: Done by default; search fields say Search, chained form fields say Next
      returnKeyType={props.multiline ? 'default' : 'done'}
      {...props}
    />
  );
}

export function Field({ label, ...props }: TextInputProps & { label?: string; ref?: React.Ref<TextInputInstance> }) {
  // The visible label is a sibling Text, so hand it to screen readers explicitly.
  return (
    <View className="mb-3">
      {label && <Text className="mb-1.5 text-[14px] text-muted">{label}</Text>}
      <Input
        accessibilityLabel={props.accessibilityLabel ?? label}
        className={`${props.multiline ? 'min-h-24' : 'h-12'} rounded-lg border bg-surface px-3.5 text-[16px] text-ink`}
        {...props}
      />
    </View>
  );
}

/** Icon-only button: 24px icon, 44px tap area. */
export function IconButton({ icon, label, onPress, color = '#faf9f7', filled }: { icon: string; label: string; onPress: () => void; color?: string; filled?: boolean }) {
  return (
    <Pressable onPress={() => { haptics.select(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} className="h-12 w-12 items-center justify-center rounded-full active:bg-surface">
      <Icon name={icon} size={24} color={color} filled={filled} />
    </Pressable>
  );
}

/** Section label: small, muted, sentence case. Sits closer to its content (8) than to what's above (24). */
export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View className="mb-2 mt-6 min-h-6 flex-row items-center justify-between">
      <Text className="text-[14px] font-medium text-muted">{children}</Text>
      {right}
    </View>
  );
}

/**
 * Empty state, centred in the screen: an icon, a human sentence about what will be here, and the one
 * next step. It fades up gently so an empty screen reads as calm, not broken.
 */
export function Empty({ icon, title, body, action, fill, inline }: {
  icon: string; title: string; body?: string; action?: { label: string; onPress: () => void };
  /** Centre in the space the parent gives it (flex-1), e.g. above a pinned footer, instead of in the window */
  fill?: boolean;
  /** Under other content (a tab of a detail page): same look, no screen-height spacer */
  inline?: boolean;
}) {
  const { height } = useWindowDimensions();
  const hydrated = useHydrated();
  const m = useMotion();
  const desktop = useDesktop();
  return (
    // By default most of the window minus the app bar and tab bar (desktop: top bar, title and page padding),
    // so the block sits in the visual centre
    <View className={`items-center justify-center px-8 ${fill ? 'flex-1 py-8' : inline ? 'py-12' : ''}`} style={fill || inline ? undefined : { minHeight: Math.max(320, (hydrated ? height : 0) - (desktop ? 180 : 200)) }}>
      {/* Classes on a plain View: NativeWind doesn't style reanimated's Animated.View */}
      <Animated.View entering={m.reduced ? m.fade : m.enter(0)}><View className="items-center">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-surface-2"><Icon name={icon} size={28} color="#faf9f7" /></View>
        <Text className="mt-5 text-center text-[20px] font-semibold tracking-tight text-ink">{title}</Text>
        {body && <Text className="mt-2 max-w-xs text-center text-[15px] leading-[22px] text-muted">{body}</Text>}
        {action && <View className="mt-6"><Button variant="secondary" title={action.label} onPress={action.onPress} /></View>}
      </View></Animated.View>
    </View>
  );
}

/** Progressive disclosure: advanced fields stay folded until asked for. `summary` says what's inside. */
export function Disclosure({ title, summary, initiallyOpen = false, children }: { title: string; summary?: string; initiallyOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View className="mt-6 rounded-xl bg-surface">
      <Pressable onPress={() => { haptics.select(); setOpen(!open); }} accessibilityRole="button" accessibilityState={{ expanded: open }} className="min-h-14 flex-row items-center px-4 py-3 active:bg-surface-2">
        <View className="flex-1">
          <Text className="text-[15px] font-medium text-ink">{title}</Text>
          {!open && summary && <Text className="mt-0.5 text-[14px] text-muted" numberOfLines={1}>{summary}</Text>}
        </View>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Icon name="chevron-down" /></View>
      </Pressable>
      {/* NativeWind doesn't style reanimated's Animated.View, so the classes sit on a plain View inside */}
      {open && <Animated.View entering={FadeIn.duration(160)}><View className="px-4 pb-4">{children}</View></Animated.View>}
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View className="flex-row rounded-lg bg-surface p-1">
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => { if (o.value !== value) haptics.select(); onChange(o.value); }}
          hitSlop={4}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === o.value }}
          className={`h-9 flex-1 items-center justify-center rounded-md ${value === o.value ? 'bg-surface-2' : ''}`}
        >
          <Text className={`text-sm font-medium ${value === o.value ? 'text-ink' : 'text-muted'}`}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const TRACK = { w: 51, h: 31 };
const THUMB = 27;
const TRAVEL = TRACK.w - THUMB - 4;

/**
 * Brand switch in a 48px tap area. Tap to flip, or drag the thumb: it follows the finger and springs to
 * whichever side it is let go nearer (the same spring as every other moving part). Announced as a switch.
 */
export function Toggle({ value = false, onValueChange, disabled, accessibilityLabel }: {
  value?: boolean; onValueChange?: (v: boolean) => void; disabled?: boolean; accessibilityLabel?: string;
}) {
  const x = useSharedValue(value ? TRAVEL : 0);
  useEffect(() => { x.set(withSpring(value ? TRAVEL : 0, SPRING)); }, [value, x]);
  // Drag state lives in shared values (not refs): the handlers are built during render
  const start = useSharedValue(0);
  const moved = useSharedValue(false);
  const pan = useMemo(() => {
    const settle = (on: boolean) => {
      if (disabled || on === value) { x.set(withSpring(value ? TRAVEL : 0, SPRING)); return; }
      haptics.select();
      onValueChange?.(on);
    };
    return {
      settle,
      handlers: PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        // A vertical swipe that starts here still scrolls the page
        onPanResponderTerminationRequest: () => !moved.get(),
        onPanResponderGrant: () => { start.set(x.get()); moved.set(false); },
        onPanResponderMove: (_, g) => {
          if (Math.abs(g.dx) > 4) moved.set(true);
          if (moved.get()) x.set(Math.min(TRAVEL, Math.max(0, start.get() + g.dx)));
        },
        onPanResponderRelease: () => settle(moved.get() ? x.get() > TRAVEL / 2 : !value),
        onPanResponderTerminate: () => x.set(withSpring(value ? TRAVEL : 0, SPRING)),
      }).panHandlers,
    };
  }, [disabled, value, onValueChange, x, start, moved]);
  const c = useColors();
  const off = c.line, on = c.brand;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(x.get(), [0, TRAVEL], [off, on]) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View
      {...pan.handlers}
      accessible
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => pan.settle(!value)}
      focusable={!disabled}
      {...((Platform.OS === 'web' ? { onKeyDown: (e: { key: string; preventDefault: () => void }) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pan.settle(!value); } } } : {}) as object)}
      className={`min-h-12 min-w-14 items-center justify-center ${disabled ? 'opacity-40' : ''}`}
    >
      <Animated.View style={[{ width: TRACK.w, height: TRACK.h, borderRadius: TRACK.h / 2, padding: 2, justifyContent: 'center' }, track]}>
        <Animated.View style={[{ width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: c.canvas === '#ffffff' ? '#ffffff' : c.ink, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } }, thumb]} />
      </Animated.View>
    </View>
  );
}

/** A finishing button's morph: show the tick, then move on once it has landed. */
export function useSuccess() {
  const [done, setDone] = useState(false);
  const { reduced } = useMotion();
  const finish = (then: () => void) => { setDone(true); setTimeout(then, reduced ? 300 : 650); };
  return [done, finish] as const;
}

/** Fixed-width date column so every row's icon and text start on the same line. */
export function DateStamp({ d }: { d: Date }) {
  return (
    <View className="mr-3 w-8 items-center">
      <Text className="text-[12px] text-muted">{d.toLocaleDateString('en-GB', { month: 'short' })}</Text>
      <Text className="text-[17px] font-semibold leading-5 text-ink">{d.getDate()}</Text>
    </View>
  );
}

/** Back if there's history (a page opened by URL or reload has none), else to `fallback`. */
export const goBack = (fallback: Href = '/') => (router.canGoBack() ? router.back() : router.replace(fallback));

/** Desktop web registers styled versions here while its shell is mounted (src/desktop/Shell); otherwise unset. */
export const desktopDialogs: { confirm?: (title: string, message: string) => Promise<boolean>; notify?: (title: string, message: string, error?: boolean) => void } = {};

/** Cross-platform confirm (RN-web's Alert is a no-op). */
export function confirm(title: string, message: string): Promise<boolean> {
  if (Platform.OS === 'web') return desktopDialogs.confirm?.(title, message) ?? Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'OK', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export function notify(title: string, message = '') {
  if (Platform.OS === 'web') {
    if (desktopDialogs.notify) desktopDialogs.notify(title, message);
    else window.alert(message ? `${title}\n\n${message}` : title);
  }
  else Alert.alert(title, message);
}

export const relDate = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};

/** The screen's main action, pinned to the bottom (outside the ScrollView) so it never needs scrolling to reach. */
/** True inside a Footer that is riding the keyboard: its buttons become a floating pill just above the keys. */
const Docked = createContext(false);
/** The Footer's height, so the scroll area above it knows how far up to lift a focused field. */
const BarHeight = createContext<{ h: number; set: (h: number) => void }>({ h: 0, set: () => {} });

/**
 * The screen's main action, in a bar under the content. At rest it sits above the home indicator with
 * rounded, inset buttons. With the keyboard up it moves on the keyboard's own animation and floats a little
 * above it: a full pill with side margins, no safe-area padding.
 */
export function Footer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const open = useKeyboardOpen();
  const bar = useContext(BarHeight);
  return (
    <KeyboardStickyView>
      <View
        onLayout={(e) => bar.set(e.nativeEvent.layout.height)}
        className="bg-canvas px-4 pt-2"
        style={{ paddingBottom: open ? 8 : Math.max(insets.bottom - 4, 12) }}
      >
        {/* At rest, content scrolls under a soft fade instead of being cut by a hard line */}
        {!open && (
          <View pointerEvents="none" className="absolute inset-x-0 -top-6 h-6">
            {[0.15, 0.35, 0.6, 0.85].map((o) => <View key={o} className="flex-1 bg-canvas" style={{ opacity: o }} />)}
          </View>
        )}
        <Docked.Provider value={open}>{children}</Docked.Provider>
      </View>
    </KeyboardStickyView>
  );
}

/** A screen with fields and (often) a Footer: put the content in a KeyboardScroll, then the Footer. */
export function KeyboardScreen({ children }: { children: ReactNode }) {
  const [h, set] = useState(0);
  return (
    <BarHeight.Provider value={{ h, set }}>
      {/* Forms stay a readable width on desktop; phones are narrower than the cap */}
      <View className="w-full max-w-[720px] flex-1 bg-canvas">{children}</View>
    </BarHeight.Provider>
  );
}

cssInterop(KeyboardAwareScrollView, { className: 'style', contentContainerClassName: 'contentContainerStyle' });

/**
 * The scrolling part of a KeyboardScreen. It grows by the keyboard's height while the keyboard is up and
 * scrolls the focused field to sit just above the docked Footer, so every input stays reachable on short phones.
 */
export function KeyboardScroll({ children, contentContainerClassName }: { children: ReactNode; contentContainerClassName?: string }) {
  const bar = useContext(BarHeight);
  return (
    <KeyboardAwareScrollView
      className="flex-1"
      contentContainerClassName={contentContainerClassName}
      keyboardShouldPersistTaps="handled"
      bottomOffset={bar.h + 16}
    >
      {children}
      {/* Room for the docked bar, so the last field can scroll clear of it */}
      <View style={{ height: bar.h }} />
    </KeyboardAwareScrollView>
  );
}

/**
 * One row of a list: cascades in 40ms after the row above (first screenful only), fades out when removed,
 * and slides to its new place when a row above it comes or goes. Plain fades under reduced motion.
 */
export function Row({ index = 0, children }: { index?: number; children: ReactNode }) {
  const m = useMotion();
  return <Animated.View entering={m.enter(index)} exiting={m.exit} layout={m.layout}>{children}</Animated.View>;
}

/** Wraps a FlatList renderItem so every row is a Row (use with Animated.FlatList + itemLayoutAnimation). */
export const rowed = <T,>(render: (info: { item: T; index: number }) => ReactNode) =>
  function RowItem(info: { item: T; index: number }) { return <Row index={info.index}>{render(info)}</Row>; };
