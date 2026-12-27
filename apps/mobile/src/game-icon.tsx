import ArrowLeft from "lucide-react-native/icons/arrow-left";
import Bot from "lucide-react-native/icons/bot";
import Copy from "lucide-react-native/icons/copy";
import Share2 from "lucide-react-native/icons/share-2";
import WifiOff from "lucide-react-native/icons/wifi-off";
import Check from "lucide-react-native/icons/check";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Globe from "lucide-react-native/icons/globe";
import Flag from "lucide-react-native/icons/flag";
import House from "lucide-react-native/icons/house";
import Layers from "lucide-react-native/icons/layers";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import ListOrdered from "lucide-react-native/icons/list-ordered";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import LogOut from "lucide-react-native/icons/log-out";
import Minus from "lucide-react-native/icons/minus";
import Play from "lucide-react-native/icons/play";
import Plus from "lucide-react-native/icons/plus";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import Search from "lucide-react-native/icons/search";
import ShoppingBag from "lucide-react-native/icons/shopping-bag";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import Target from "lucide-react-native/icons/target";
import Trophy from "lucide-react-native/icons/trophy";
import UsersRound from "lucide-react-native/icons/users-round";
import X from "lucide-react-native/icons/x";
import Svg, { Path } from "react-native-svg";

import { palette } from "./game-design";

const icons = {
  home: House, friends: UsersRound, target: Target, trophy: Trophy, store: ShoppingBag,
  classic: LayoutGrid, stages: ListOrdered, cpu: Bot, private: LockKeyhole, public: Globe,
  spin: RotateCw, offline: WifiOff, copy: Copy, share: Share2,
  back: ArrowLeft, settings: SlidersHorizontal, mode: Layers, play: Play, flag: Flag, exit: LogOut,
  check: Check, previous: ChevronLeft, next: ChevronRight, close: X, plus: Plus, minus: Minus, search: Search,
};

export type GameIconName = keyof typeof icons | "wicket";

export function GameIcon({ name, color = palette.ink, size = 22 }: {
  name: GameIconName; color?: string; size?: number;
}) {
  if (name === "wicket") return <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <Path d="M5 7h14m-12 1v12m5-12v12m5-12v12M8 4h8"
      fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>;
  const Icon = icons[name];
  return <Icon size={size} color={color} strokeWidth={2} aria-hidden />;
}
