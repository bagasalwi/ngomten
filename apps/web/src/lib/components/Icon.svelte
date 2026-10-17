<script lang="ts" module>
  // Lucide (shadcn's icon set), one subpath import per icon so only used glyphs are bundled.
  // Lucide has no brand marks: Instagram, Facebook, YouTube, TikTok and X stay Tabler icons.
  import ActivityIcon from "@lucide/svelte/icons/activity";
  import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import BuildingIcon from "@lucide/svelte/icons/building";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import ChevronUpIcon from "@lucide/svelte/icons/chevron-up";
  import ChevronsUpDownIcon from "@lucide/svelte/icons/chevrons-up-down";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import CircleXIcon from "@lucide/svelte/icons/circle-x";
  import ClockIcon from "@lucide/svelte/icons/clock";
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
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import SunIcon from "@lucide/svelte/icons/sun";
  import TrashIcon from "@lucide/svelte/icons/trash";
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
  import IconBrandFacebook from "@tabler/icons-svelte/icons/brand-facebook";
  import IconBrandInstagram from "@tabler/icons-svelte/icons/brand-instagram";
  import IconBrandTiktok from "@tabler/icons-svelte/icons/brand-tiktok";
  import IconBrandX from "@tabler/icons-svelte/icons/brand-x";
  import IconBrandYoutube from "@tabler/icons-svelte/icons/brand-youtube";

  /** App-level icon names (kept stable for callers) → icon components. */
  const ICONS: Record<string, any> = {
    "chevron-left": ChevronLeftIcon, "chevron-right": ChevronRightIcon, "chevron-down": ChevronDownIcon, "chevron-up": ChevronUpIcon, "arrow-left": ArrowLeftIcon, "dashboard": LayoutDashboardIcon, "content": FolderIcon, "folder": FolderIcon, "publishing": RocketIcon, "rocket": RocketIcon, "templates": LayoutTemplateIcon, "palette": PaletteIcon, "captions": PencilIcon, "pen": PencilIcon, "edit": PencilIcon, "assets": ImageIcon, "image": ImageIcon, "photo": ImageIcon, "carousel": GalleryHorizontalIcon, "jobs": ListTodoIcon, "gear": SettingsIcon, "cog": SettingsIcon, "settings": SettingsIcon, "sliders": SlidersHorizontalIcon, "menu": MenuIcon, "newspaper": NewspaperIcon, "news": NewspaperIcon, "siren": TriangleAlertIcon, "alert-triangle": TriangleAlertIcon, "warning": TriangleAlertIcon, "columns": Columns2Icon, "split": Columns2Icon, "film": FilmIcon, "reel": FilmIcon, "video": VideoIcon, "shield": ShieldIcon, "safe-zone": ShieldIcon, "coffee": CoffeeIcon, "search": SearchIcon, "zap": ZapIcon, "lightning": ZapIcon, "sparkles": SparklesIcon, "sun": SunIcon, "moon": MoonIcon, "download": DownloadIcon, "upload": UploadIcon, "play": PlayIcon, "pause": PauseIcon, "send": SendIcon, "paper-plane": SendIcon, "copy": CopyIcon, "check": CheckIcon, "flag": FlagIcon, "heart": HeartIcon, "like": HeartIcon, "message": MessageCircleIcon, "comment": MessageCircleIcon, "share": Share2Icon, "music": ListMusicIcon, "audio": ListMusicIcon, "inbox": InboxIcon, "check-circle": CircleCheckIcon, "x-circle": CircleXIcon, "plus": PlusIcon, "minus": MinusIcon, "clock": ClockIcon, "lock": LockIcon, "user": UserIcon, "users": UsersIcon, "eye": EyeIcon, "eye-off": EyeOffIcon, "log-out": LogOutIcon, "logout": LogOutIcon, "trash": TrashIcon, "trash-2": TrashIcon, "delete": TrashIcon, "refresh": RefreshCwIcon, "close": XIcon, "more": EllipsisIcon, "external-link": ExternalLinkIcon, "maximize": MaximizeIcon, "info": InfoIcon, "volume": Volume2Icon, "volume-off": VolumeXIcon, "move": MoveIcon, "activity": ActivityIcon, "rss": RssIcon, "sources": RssIcon, "workspace": BuildingIcon, "workspaces": BuildingIcon, "selector": ChevronsUpDownIcon, "brand": IdCardIcon, "bank": LandmarkIcon, "website": GlobeIcon, "add-template": CopyPlusIcon, "arrow-up": ArrowUpIcon, "arrow-down": ArrowDownIcon, "monitor": MonitorIcon, "panel-left": PanelLeftIcon, "loader": LoaderCircleIcon,
  };
  const BRANDS: Record<string, any> = {
    instagram: IconBrandInstagram, facebook: IconBrandFacebook, tiktok: IconBrandTiktok, youtube: IconBrandYoutube, x: IconBrandX, twitter: IconBrandX,
  };
</script>

<script lang="ts">
  let { name, size = 16, class: className = "" }: { name: string; size?: number | string; class?: string } = $props();

  const px = $derived(typeof size === "number" ? size : parseFloat(String(size)) || 16);
  const brand = $derived(BRANDS[name]);
  const Component = $derived(ICONS[name] ?? DotIcon);
  $effect(() => { if (import.meta.env.DEV && !ICONS[name] && !BRANDS[name]) console.warn(`[Icon] unknown icon name "${name}"`); });
</script>

{#if brand}
  {@const Brand = brand}
  <Brand size={px} stroke={2} class={className} aria-hidden="true" />
{:else}
  <Component size={px} strokeWidth={2} class={className} aria-hidden="true" />
{/if}
