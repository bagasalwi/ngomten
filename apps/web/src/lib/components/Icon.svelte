<script lang="ts" module>
  // Lucide (shadcn's icon set), one subpath import per icon so only used glyphs are bundled.
  // Lucide has no brand marks: Instagram, Facebook, YouTube, TikTok and X stay Tabler icons.
  import ActivityIcon from "@lucide/svelte/icons/activity";
  import ArchiveIcon from "@lucide/svelte/icons/archive";
  import ArchiveRestoreIcon from "@lucide/svelte/icons/archive-restore";
  import Undo2Icon from "@lucide/svelte/icons/undo-2";
  import Redo2Icon from "@lucide/svelte/icons/redo-2";
  import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import CaptionsIcon from "@lucide/svelte/icons/captions";
  import RecycleIcon from "@lucide/svelte/icons/recycle";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import BuildingIcon from "@lucide/svelte/icons/building";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import GripVerticalIcon from "@lucide/svelte/icons/grip-vertical";
  import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import ChevronUpIcon from "@lucide/svelte/icons/chevron-up";
  import ChevronsUpDownIcon from "@lucide/svelte/icons/chevrons-up-down";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import CircleXIcon from "@lucide/svelte/icons/circle-x";
  import ClockIcon from "@lucide/svelte/icons/clock";
  import CalendarIcon from "@lucide/svelte/icons/calendar";
  import CoffeeIcon from "@lucide/svelte/icons/coffee";
  import Columns2Icon from "@lucide/svelte/icons/columns-2";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import CopyPlusIcon from "@lucide/svelte/icons/copy-plus";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import EyeIcon from "@lucide/svelte/icons/eye";
  import EyeOffIcon from "@lucide/svelte/icons/eye-off";
  import FilmIcon from "@lucide/svelte/icons/film";
  import FlagIcon from "@lucide/svelte/icons/flag";
  import FolderIcon from "@lucide/svelte/icons/folder";
  import GalleryHorizontalIcon from "@lucide/svelte/icons/gallery-horizontal";
  import GlobeIcon from "@lucide/svelte/icons/globe";
  import HeartIcon from "@lucide/svelte/icons/heart";
  import IdCardIcon from "@lucide/svelte/icons/id-card";
  import ImageIcon from "@lucide/svelte/icons/image";
  import InboxIcon from "@lucide/svelte/icons/inbox";
  import InfoIcon from "@lucide/svelte/icons/info";
  import LandmarkIcon from "@lucide/svelte/icons/landmark";
  import LayoutDashboardIcon from "@lucide/svelte/icons/layout-dashboard";
  import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
  import ListMusicIcon from "@lucide/svelte/icons/list-music";
  import ListTodoIcon from "@lucide/svelte/icons/list-todo";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import LockIcon from "@lucide/svelte/icons/lock";
  import LogOutIcon from "@lucide/svelte/icons/log-out";
  import MaximizeIcon from "@lucide/svelte/icons/maximize";
  import MenuIcon from "@lucide/svelte/icons/menu";
  import MessageCircleIcon from "@lucide/svelte/icons/message-circle";
  import MinusIcon from "@lucide/svelte/icons/minus";
  import TextAlignStartIcon from "@lucide/svelte/icons/text-align-start";
  import TextAlignCenterIcon from "@lucide/svelte/icons/text-align-center";
  import TextAlignEndIcon from "@lucide/svelte/icons/text-align-end";
  import MonitorIcon from "@lucide/svelte/icons/monitor";
  import MoonIcon from "@lucide/svelte/icons/moon";
  import MoveIcon from "@lucide/svelte/icons/move";
  import NewspaperIcon from "@lucide/svelte/icons/newspaper";
  import PaletteIcon from "@lucide/svelte/icons/palette";
  import PanelLeftIcon from "@lucide/svelte/icons/panel-left";
  import PauseIcon from "@lucide/svelte/icons/pause";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import PlayIcon from "@lucide/svelte/icons/play";
  import PlusIcon from "@lucide/svelte/icons/plus";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import RocketIcon from "@lucide/svelte/icons/rocket";
  import RssIcon from "@lucide/svelte/icons/rss";
  import SearchIcon from "@lucide/svelte/icons/search";
  import SendIcon from "@lucide/svelte/icons/send";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import Share2Icon from "@lucide/svelte/icons/share-2";
  import ShieldIcon from "@lucide/svelte/icons/shield";
  import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
  import LayoutGridIcon from "@lucide/svelte/icons/layout-grid";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import SunIcon from "@lucide/svelte/icons/sun";
  import TrashIcon from "@lucide/svelte/icons/trash";
  import ScissorsIcon from "@lucide/svelte/icons/scissors";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import UploadIcon from "@lucide/svelte/icons/upload";
  import UserIcon from "@lucide/svelte/icons/user";
  import UsersIcon from "@lucide/svelte/icons/users";
  import VideoIcon from "@lucide/svelte/icons/video";
  import Volume2Icon from "@lucide/svelte/icons/volume-2";
  import VolumeXIcon from "@lucide/svelte/icons/volume-x";
  import XIcon from "@lucide/svelte/icons/x";
  import ZapIcon from "@lucide/svelte/icons/zap";
  import DotIcon from "@lucide/svelte/icons/dot";
  import CameraIcon from "@lucide/svelte/icons/camera";
  import StickerIcon from "@lucide/svelte/icons/sticker";
  import BellIcon from "@lucide/svelte/icons/bell";
  import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
  import FileTextIcon from "@lucide/svelte/icons/file-text";
  import SmartphoneIcon from "@lucide/svelte/icons/smartphone";
  import TagIcon from "@lucide/svelte/icons/tag";
  import LinkIcon from "@lucide/svelte/icons/link";
  import TypeIcon from "@lucide/svelte/icons/type";
  import ListOrderedIcon from "@lucide/svelte/icons/list-ordered";
  import StampIcon from "@lucide/svelte/icons/stamp";
  import PanelBottomIcon from "@lucide/svelte/icons/panel-bottom";
  import RectangleHorizontalIcon from "@lucide/svelte/icons/rectangle-horizontal";
  import BlendIcon from "@lucide/svelte/icons/blend";
  import BookOpenIcon from "@lucide/svelte/icons/book-open";
  import KeyRoundIcon from "@lucide/svelte/icons/key-round";
  import MailIcon from "@lucide/svelte/icons/mail";
  import ShieldCheckIcon from "@lucide/svelte/icons/shield-check";

  /** App-level icon names (kept stable for callers) → icon components. */
  const ICONS: Record<string, any> = {
    "tag": TagIcon, "link": LinkIcon, "type": TypeIcon, "list-ordered": ListOrderedIcon, "stamp": StampIcon, "panel-bottom": PanelBottomIcon, "card": RectangleHorizontalIcon,
    "chevron-left": ChevronLeftIcon, "chevron-right": ChevronRightIcon, "chevron-down": ChevronDownIcon, "chevron-up": ChevronUpIcon, "arrow-left": ArrowLeftIcon, "dashboard": LayoutDashboardIcon, "content": FolderIcon, "folder": FolderIcon, "publishing": RocketIcon, "rocket": RocketIcon, "templates": LayoutTemplateIcon, "palette": PaletteIcon, "captions": CaptionsIcon, "recycle": RecycleIcon, "pen": PencilIcon, "edit": PencilIcon, "assets": ImageIcon, "image": ImageIcon, "photo": ImageIcon, "carousel": GalleryHorizontalIcon, "jobs": ListTodoIcon, "gear": SettingsIcon, "cog": SettingsIcon, "settings": SettingsIcon, "sliders": SlidersHorizontalIcon, "menu": MenuIcon, "newspaper": NewspaperIcon, "news": NewspaperIcon, "siren": TriangleAlertIcon, "alert-triangle": TriangleAlertIcon, "warning": TriangleAlertIcon, "columns": Columns2Icon, "split": Columns2Icon, "film": FilmIcon, "reel": FilmIcon, "video": VideoIcon, "shield": ShieldIcon, "safe-zone": ShieldIcon, "coffee": CoffeeIcon, "search": SearchIcon, "zap": ZapIcon, "lightning": ZapIcon, "sparkles": SparklesIcon, "sun": SunIcon, "moon": MoonIcon, "download": DownloadIcon, "upload": UploadIcon, "play": PlayIcon, "pause": PauseIcon, "send": SendIcon, "paper-plane": SendIcon, "copy": CopyIcon, "check": CheckIcon, "flag": FlagIcon, "heart": HeartIcon, "like": HeartIcon, "message": MessageCircleIcon, "comment": MessageCircleIcon, "share": Share2Icon, "music": ListMusicIcon, "audio": ListMusicIcon, "inbox": InboxIcon, "check-circle": CircleCheckIcon, "x-circle": CircleXIcon, "plus": PlusIcon, "minus": MinusIcon, "align-left": TextAlignStartIcon, "align-center": TextAlignCenterIcon, "align-right": TextAlignEndIcon, "clock": ClockIcon, "calendar": CalendarIcon, "lock": LockIcon, "user": UserIcon, "users": UsersIcon, "eye": EyeIcon, "eye-off": EyeOffIcon, "log-out": LogOutIcon, "logout": LogOutIcon, "trash": TrashIcon, "scissors": ScissorsIcon, "trash-2": TrashIcon, "delete": TrashIcon, "refresh": RefreshCwIcon, "close": XIcon, "more": EllipsisIcon, "external-link": ExternalLinkIcon, "maximize": MaximizeIcon, "info": InfoIcon, "volume": Volume2Icon, "volume-off": VolumeXIcon, "move": MoveIcon, "grip": GripVerticalIcon, "activity": ActivityIcon, "undo": Undo2Icon, "redo": Redo2Icon, "rss": RssIcon, "sources": RssIcon, "workspace": BuildingIcon, "workspaces": BuildingIcon, "selector": ChevronsUpDownIcon, "brand": IdCardIcon, "bank": LandmarkIcon, "website": GlobeIcon, "add-template": CopyPlusIcon, "arrow-up": ArrowUpIcon, "arrow-down": ArrowDownIcon, "monitor": MonitorIcon, "panel-left": PanelLeftIcon, "loader": LoaderCircleIcon, "camera": CameraIcon, "sticker": StickerIcon,
    "bell": BellIcon, "clipboard-paste": ClipboardPasteIcon, "file-text": FileTextIcon, "smartphone": SmartphoneIcon, "grid": LayoutGridIcon,
    "key": KeyRoundIcon, "guide": BookOpenIcon, "glass": BlendIcon, "mail": MailIcon, "shield-check": ShieldCheckIcon, "archive": ArchiveIcon, "unarchive": ArchiveRestoreIcon,
  };
  /** Brand marks (Lucide ships none): path data from Tabler Icons (MIT), drawn as outline strokes. */
  const BRAND_PATHS: Record<string, string[]> = {
    instagram: ["M3 7a4 4 0 0 1 4 -4h10a4 4 0 0 1 4 4v10a4 4 0 0 1 -4 4h-10a4 4 0 0 1 -4 -4l0 -10", "M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 0 0 -7 0", "M17 7v.01"],
    facebook: ["M7 10v4h3v7h4v-7h3l1 -4h-4v-2a1 1 0 0 1 1 -1h3v-4h-3a5 5 0 0 0 -5 5v2h-3"],
    tiktok: ["M21 7.917v4.034a9.948 9.948 0 0 1 -5 -1.951v4.5a6.5 6.5 0 1 1 -8 -6.326v4.326a2.5 2.5 0 1 0 4 2v-11.5h4.083a6.005 6.005 0 0 0 4.917 4.917"],
    youtube: ["M2 8a4 4 0 0 1 4 -4h12a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-8", "M10 9l5 3l-5 3l0 -6"],
    x: ["M4 4l11.733 16h4.267l-11.733 -16l-4.267 0", "M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772"],
  };
  BRAND_PATHS.twitter = BRAND_PATHS.x;
</script>

<script lang="ts">
  let { name, size = 16, class: className = "" }: { name: string; size?: number | string; class?: string } = $props();

  const px = $derived(typeof size === "number" ? size : parseFloat(String(size)) || 16);
  const brand = $derived(BRAND_PATHS[name]);
  const Component = $derived(ICONS[name] ?? DotIcon);
  $effect(() => { if (import.meta.env.DEV && !ICONS[name] && !BRAND_PATHS[name]) console.warn(`[Icon] unknown icon name "${name}"`); });
</script>

{#if brand}
  <svg xmlns="http://www.w3.org/2000/svg" width={px} height={px} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={["lucide-icon", className]} aria-hidden="true">
    {#each brand as d (d)}<path {d} />{/each}
  </svg>
{:else}
  <Component size={px} strokeWidth={2} class={className} aria-hidden="true" />
{/if}
