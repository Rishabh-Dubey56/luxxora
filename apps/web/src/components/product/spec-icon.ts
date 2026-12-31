import {
  AudioLines, BatteryCharging, Bluetooth, Box, Camera, Cpu, Droplets, Feather, Gauge, Gem, HardDrive, HeartPulse, Lightbulb, Monitor, Package, PlugZap, Ruler, Timer, type LucideIcon,
} from 'lucide-react';
import type { SpecDto } from '@luxora/shared-types';

/** First match wins, so the narrow words come before the broad ones. */
const RULES: [RegExp, LucideIcon][] = [
  [/in the box|contents|includes/i, Package],
  [/water|dust|splash|ip\d/i, Droplets],
  [/charg|usb|input|port/i, PlugZap],
  [/battery|playback|runtime|capacity.*mah|power/i, BatteryCharging],
  [/bluetooth|wireless|wi-?fi|connect|network/i, Bluetooth],
  [/weight|weighs/i, Feather],
  [/health|heart|sensor/i, HeartPulse],
  [/camera|lens|photo|video/i, Camera],
  [/chip|processor|cpu|graphics|gpu|memory/i, Cpu],
  [/storage|drive\b/i, HardDrive],
  [/display|screen|resolution|panel|field of view/i, Monitor],
  [/driver|sound|frequency|codec|speaker|audio|noise/i, AudioLines],
  [/light|bright|lumen|led/i, Lightbulb],
  [/latency|polling|refresh|speed|dpi/i, Gauge],
  [/movement|time|hours|reserve|burn/i, Timer],
  [/material|glass|metal|case|crystal|finish|body|frame/i, Gem],
  [/size|height|width|diameter|dimension|length/i, Ruler],
];

export const specIcon = (s: SpecDto): LucideIcon => (RULES.find(([r]) => r.test(s.label)) ?? RULES.find(([r]) => r.test(`${s.group} ${s.value}`)))?.[1] ?? Box;
