import { createContext, ReactNode, useContext, useState } from 'react';
import { Alert, Image, Platform, Pressable, type TextInputInstance, Switch, SwitchProps, TextInput, TextInputProps, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withSpring, ZoomIn } from 'react-native-reanimated';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Currency, User } from '@/core/types';
import { formatMoney } from '@/core/money/currency';
import { Text } from './Text';
import { Icon } from './icons';
import { haptics } from '@/infrastructure/haptics';
import { KeyboardAwareScrollView, KeyboardStickyView, useKeyboardOpen } from '@/infrastructure/keyboard';
import { cssInterop } from 'nativewind';

/** Quick and settled, no wobble: a press dips and comes back like something physical. */
const SPRING = { damping: 18, stiffness: 420, mass: 0.6 };

/** Press feedback: the whole control dips slightly while a finger is on it. */
function usePressScale(to: number) {
  const s = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return { style, onPressIn: () => s.set(withSpring(to, SPRING)), onPressOut: () => s.set(withSpring(1, SPRING)) };
}

export const initials = (name: string) =>
  name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

export function Avatar({ user, size = 36 }: { user?: User; size?: number }) {
  // The uri that failed (expired signed URL, offline, deleted file): initials until a pull brings a new one.
  const [failed, setFailed] = useState<string>();
  if (user?.avatar && user.avatar !== failed) {
    return (
      <Image
        source={{ uri: user.avatar }}
        onError={() => setFailed(user.avatar)}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        className="border-2 border-canvas bg-surface-2"
        accessibilityLabel={user.name}
      />
    );
  }
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: user?.color ?? '#373737' }}
      className="items-center justify-center border-2 border-canvas"
      accessibilityLabel={user?.name}
    >
      {/* includeFontPadding off + explicit line height keeps initials optically centred on Android */}
      <Text style={{ fontSize: size * 0.36, lineHeight: size * 0.44, includeFontPadding: false }} className="font-semibold text-white">
        {initials(user?.name ?? '?')}
      </Text>
    </View>
  );
}

export function AvatarStack({ users, size = 26, max = 4 }: { users: (User | undefined)[]; size?: number; max?: number }) {
  return (
    <View className="flex-row items-center">
      {users.slice(0, max).map((u, i) => (
        <View key={u?.id ?? i} style={{ marginLeft: i ? -size / 3 : 0 }}><Avatar user={u} size={size} /></View>
      ))}
      {users.length > max && <Text className="ml-1 text-xs text-muted">+{users.length - max}</Text>}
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
  const cls = `rounded-2xl bg-surface p-4 ${className}`;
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
 * White pill = the one primary action on a screen; charcoal pill = secondary. `pending` swaps the label
 * in place (same size, no spinner) while a request runs, so nothing shifts.
 */
export function Button({ title, onPress, variant = 'primary', disabled, small, icon, pending }: {
  title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean; small?: boolean; icon?: string; pending?: string | false;
}) {
  const bg = { primary: 'bg-ink', secondary: 'bg-surface-2', danger: 'bg-owe/10', ghost: 'bg-transparent' }[variant];
  const fg = { primary: 'text-canvas', secondary: 'text-ink', danger: 'text-owe', ghost: 'text-brand' }[variant];
  const color = { primary: '#191919', secondary: '#d4d4d4', danger: '#be524b', ghost: '#447acb' }[variant];
  const off = disabled || !!pending;
  const press = usePressScale(0.97);
  const docked = useContext(Docked);
  return (
    <Animated.View style={press.style}>
    <Pressable
      onPress={() => { haptics.tap(); onPress(); }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={off}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: !!pending }}
      className={`flex-row items-center justify-center ${docked ? 'rounded-none' : 'rounded-full'} ${small ? 'h-11 px-4' : 'h-[52px] px-5'} ${bg} ${disabled ? 'opacity-40' : pending ? 'opacity-70' : 'active:opacity-80'}`}
    >
      {icon && !pending && <View className="mr-1.5"><Icon name={icon} size={small ? 16 : 18} color={color} /></View>}
      <Text className={`${small ? 'text-sm' : 'text-[15px]'} font-semibold ${fg}`} numberOfLines={1}>{pending || title}</Text>
    </Pressable>
    </Animated.View>
  );
}

export function Pill({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: string }) {
  return (
    <Pressable
      onPress={() => { haptics.select(); onPress(); }}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      // Selected = blue tint + blue border + check; not selected = plain grey surface. Never colour alone.
      className={`mr-2 h-9 flex-row items-center rounded-full border px-3.5 ${active ? 'border-brand bg-brand-soft' : 'border-transparent bg-surface'}`}
    >
      {/* The check pops in when chosen, so the change reads as a response to the tap */}
      {active ? <Animated.View key="on" entering={ZoomIn.springify().damping(14)} style={{ marginRight: 6 }}><Icon name="checkmark" size={16} color="#447acb" /></Animated.View>
        : icon ? <View className="mr-1.5"><Icon name={icon} size={16} color="#9b9b9b" /></View> : null}
      <Text className={`text-sm font-medium ${active ? 'text-ink' : 'text-muted'}`}>{label}</Text>
    </Pressable>
  );
}

/** Validation banner: green when ok, coral with the message otherwise. */
export function Banner({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View className={`my-2 flex-row items-center rounded-xl px-3 py-2.5 ${ok ? 'bg-owed/10' : 'bg-owe/10'}`}>
      <Icon name={ok ? 'checkmark-circle' : 'alert-circle'} size={16} color={ok ? '#4f9768' : '#be524b'} />
      <Text className={`ml-2 flex-1 text-sm ${ok ? 'text-owed' : 'text-owe'}`}>{text}</Text>
    </View>
  );
}

/**
 * Every text field goes through here. iOS clips TextInput glyphs when the input carries a lineHeight
 * (Tailwind's text-base adds one) or fontVariant, so neither is set: font size only, height does the rest.
 * Focus is tracked in state: NativeWind's focus: variant re-renders the input mid-edit.
 */
export function Input({ className = '', onFocus, onBlur, ...props }: TextInputProps & { className?: string; ref?: React.Ref<TextInputInstance> }) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput

      onFocus={(e) => { setFocused(true); onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); onBlur?.(e); }}
      className={`${focused ? 'border-brand' : 'border-transparent'} ${className}`}
      style={{ paddingVertical: 0, textAlignVertical: props.multiline ? 'top' : 'center' }}
      {...props}
    />
  );
}

export function Field({ label, ...props }: TextInputProps & { label?: string }) {
  // The visible label is a sibling Text, so hand it to screen readers explicitly.
  return (
    <View className="mb-3">
      {label && <Text className="mb-1.5 text-[13px] text-muted">{label}</Text>}
      <Input
        accessibilityLabel={props.accessibilityLabel ?? label}
        className="h-12 rounded-xl border bg-surface px-3.5 text-[16px] text-ink"
        {...props}
      />
    </View>
  );
}

/** Icon-only button: 24px icon, 44px tap area. */
export function IconButton({ icon, label, onPress, color = '#d4d4d4', filled }: { icon: string; label: string; onPress: () => void; color?: string; filled?: boolean }) {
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
      <Text className="text-[13px] font-medium text-muted">{children}</Text>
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
  return (
    // By default most of the window minus the app bar and tab bar, so the block sits in the visual centre
    <View className={`items-center justify-center px-8 ${fill ? 'flex-1 py-8' : inline ? 'py-12' : ''}`} style={fill || inline ? undefined : { minHeight: Math.max(320, height - 200) }}>
      {/* Classes on a plain View: NativeWind doesn't style reanimated's Animated.View */}
      <Animated.View entering={FadeInDown.duration(260)}><View className="items-center">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-surface-2"><Icon name={icon} size={28} color="#d4d4d4" /></View>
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
    <View className="mt-6 rounded-2xl bg-surface">
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} className="min-h-14 flex-row items-center px-4 py-3 active:bg-surface-2">
        <View className="flex-1">
          <Text className="text-[15px] font-medium text-ink">{title}</Text>
          {!open && summary && <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>{summary}</Text>}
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
    <View className="flex-row rounded-full bg-surface p-1">
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => { if (o.value !== value) haptics.select(); onChange(o.value); }}
          hitSlop={4}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === o.value }}
          className={`h-9 flex-1 items-center justify-center rounded-full ${value === o.value ? 'bg-line' : ''}`}
        >
          <Text className={`text-sm font-medium ${value === o.value ? 'text-ink' : 'text-muted'}`}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Brand switch with a 48px tap area (the bare switch is ~31px tall): tapping beside it flips it too.
 * activeThumbColor is react-native-web only (its default "on" thumb is Material teal).
 */
export function Toggle({ onValueChange, ...rest }: SwitchProps) {
  const props: SwitchProps = { ...rest, onValueChange: onValueChange && ((v: boolean) => { haptics.select(); onValueChange(v); }) };
  return (
    // Web: the switch is a checkbox whose click also reaches this Pressable, so only native gets the wider tap area
    <Pressable onPress={Platform.OS === 'web' ? undefined : () => !props.disabled && props.onValueChange?.(!props.value)} accessible={false} hitSlop={4} className="min-h-12 min-w-14 items-center justify-center">
      <Switch trackColor={{ true: '#447acb', false: '#373737' }} thumbColor="#d4d4d4" {...({ activeThumbColor: '#d4d4d4' } as object)} {...props} />
    </Pressable>
  );
}

/** Fixed-width date column so every row's icon and text start on the same line. */
export function DateStamp({ d }: { d: Date }) {
  return (
    <View className="mr-3 w-8 items-center">
      <Text className="text-[11px] text-muted">{d.toLocaleDateString(undefined, { month: 'short' })}</Text>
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
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};

/** The screen's main action, pinned to the bottom (outside the ScrollView) so it never needs scrolling to reach. */
/** True inside a Footer that is riding the keyboard: its buttons drop their rounding and go edge to edge. */
const Docked = createContext(false);
/** The Footer's height, so the scroll area above it knows how far up to lift a focused field. */
const BarHeight = createContext<{ h: number; set: (h: number) => void }>({ h: 0, set: () => {} });

/**
 * The screen's main action, in a bar under the content. At rest it sits above the home indicator with
 * rounded, inset buttons. With the keyboard up it moves on the keyboard's own animation, touching its top
 * edge: no gap, no safe-area padding, flat full-width buttons.
 */
export function Footer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const open = useKeyboardOpen();
  const bar = useContext(BarHeight);
  return (
    <KeyboardStickyView>
      <View
        onLayout={(e) => bar.set(e.nativeEvent.layout.height)}
        className={`bg-canvas ${open ? '' : 'px-4 pt-2'}`}
        style={{ paddingBottom: open ? 0 : Math.max(insets.bottom - 4, 12) }}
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
      <View className="flex-1 bg-canvas">{children}</View>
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
    </KeyboardAwareScrollView>
  );
}
