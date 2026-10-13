<script lang="ts" context="module">
  // Tabler Icons, one subpath import per icon so only used glyphs are bundled.
  import IconActivity from "@tabler/icons-svelte/icons/activity";
  import IconAdjustmentsHorizontal from "@tabler/icons-svelte/icons/adjustments-horizontal";
  import IconAlertTriangle from "@tabler/icons-svelte/icons/alert-triangle";
  import IconArrowLeft from "@tabler/icons-svelte/icons/arrow-left";
  import IconArrowsMove from "@tabler/icons-svelte/icons/arrows-move";
  import IconBolt from "@tabler/icons-svelte/icons/bolt";
  import IconBrandFacebook from "@tabler/icons-svelte/icons/brand-facebook";
  import IconBrandInstagram from "@tabler/icons-svelte/icons/brand-instagram";
  import IconBrandTiktok from "@tabler/icons-svelte/icons/brand-tiktok";
  import IconBrandX from "@tabler/icons-svelte/icons/brand-x";
  import IconBrandYoutube from "@tabler/icons-svelte/icons/brand-youtube";
  import IconCarouselHorizontal from "@tabler/icons-svelte/icons/carousel-horizontal";
  import IconCheck from "@tabler/icons-svelte/icons/check";
  import IconChevronDown from "@tabler/icons-svelte/icons/chevron-down";
  import IconChevronLeft from "@tabler/icons-svelte/icons/chevron-left";
  import IconChevronRight from "@tabler/icons-svelte/icons/chevron-right";
  import IconChevronUp from "@tabler/icons-svelte/icons/chevron-up";
  import IconCircleCheck from "@tabler/icons-svelte/icons/circle-check";
  import IconCircleX from "@tabler/icons-svelte/icons/circle-x";
  import IconClock from "@tabler/icons-svelte/icons/clock";
  import IconClockPlay from "@tabler/icons-svelte/icons/clock-play";
  import IconCoffee from "@tabler/icons-svelte/icons/coffee";
  import IconColumns2 from "@tabler/icons-svelte/icons/columns-2";
  import IconCopy from "@tabler/icons-svelte/icons/copy";
  import IconDots from "@tabler/icons-svelte/icons/dots";
  import IconDownload from "@tabler/icons-svelte/icons/download";
  import IconExternalLink from "@tabler/icons-svelte/icons/external-link";
  import IconEye from "@tabler/icons-svelte/icons/eye";
  import IconEyeOff from "@tabler/icons-svelte/icons/eye-off";
  import IconFlag from "@tabler/icons-svelte/icons/flag";
  import IconFolder from "@tabler/icons-svelte/icons/folder";
  import IconHeart from "@tabler/icons-svelte/icons/heart";
  import IconInbox from "@tabler/icons-svelte/icons/inbox";
  import IconInfoCircle from "@tabler/icons-svelte/icons/info-circle";
  import IconLayoutDashboard from "@tabler/icons-svelte/icons/layout-dashboard";
  import IconLock from "@tabler/icons-svelte/icons/lock";
  import IconLogout from "@tabler/icons-svelte/icons/logout";
  import IconMaximize from "@tabler/icons-svelte/icons/maximize";
  import IconMenu2 from "@tabler/icons-svelte/icons/menu-2";
  import IconMessageCircle from "@tabler/icons-svelte/icons/message-circle";
  import IconMoon from "@tabler/icons-svelte/icons/moon";
  import IconMovie from "@tabler/icons-svelte/icons/movie";
  import IconMusic from "@tabler/icons-svelte/icons/music";
  import IconNews from "@tabler/icons-svelte/icons/news";
  import IconPalette from "@tabler/icons-svelte/icons/palette";
  import IconPencil from "@tabler/icons-svelte/icons/pencil";
  import IconPhoto from "@tabler/icons-svelte/icons/photo";
  import IconPlayerPauseFilled from "@tabler/icons-svelte/icons/player-pause-filled";
  import IconPlayerPlayFilled from "@tabler/icons-svelte/icons/player-play-filled";
  import IconPlus from "@tabler/icons-svelte/icons/plus";
  import IconMinus from "@tabler/icons-svelte/icons/minus";
  import IconPointFilled from "@tabler/icons-svelte/icons/point-filled";
  import IconRefresh from "@tabler/icons-svelte/icons/refresh";
  import IconRocket from "@tabler/icons-svelte/icons/rocket";
  import IconRss from "@tabler/icons-svelte/icons/rss";
  import IconBuilding from "@tabler/icons-svelte/icons/building";
  import IconSelector from "@tabler/icons-svelte/icons/selector";
  import IconSearch from "@tabler/icons-svelte/icons/search";
  import IconSend from "@tabler/icons-svelte/icons/send";
  import IconSettings from "@tabler/icons-svelte/icons/settings";
  import IconShare from "@tabler/icons-svelte/icons/share";
  import IconShield from "@tabler/icons-svelte/icons/shield";
  import IconSparkles from "@tabler/icons-svelte/icons/sparkles";
  import IconSun from "@tabler/icons-svelte/icons/sun";
  import IconTemplate from "@tabler/icons-svelte/icons/template";
  import IconTrash from "@tabler/icons-svelte/icons/trash";
  import IconUpload from "@tabler/icons-svelte/icons/upload";
  import IconUser from "@tabler/icons-svelte/icons/user";
  import IconUsers from "@tabler/icons-svelte/icons/users";
  import IconVideo from "@tabler/icons-svelte/icons/video";
  import IconVolume from "@tabler/icons-svelte/icons/volume";
  import IconVolumeOff from "@tabler/icons-svelte/icons/volume-off";
  import IconX from "@tabler/icons-svelte/icons/x";
  import IconIdBadge2 from "@tabler/icons-svelte/icons/id-badge-2";
  import IconBuildingBank from "@tabler/icons-svelte/icons/building-bank";
  import IconWorld from "@tabler/icons-svelte/icons/world";
  import IconLayoutGridAdd from "@tabler/icons-svelte/icons/layout-grid-add";
  import IconArrowUp from "@tabler/icons-svelte/icons/arrow-up";
  import IconArrowDown from "@tabler/icons-svelte/icons/arrow-down";

  /** App-level icon names (kept stable for callers) → Tabler icon components. */
  const ICONS: Record<string, any> = {
    "chevron-left": IconChevronLeft, "chevron-right": IconChevronRight, "chevron-down": IconChevronDown, "chevron-up": IconChevronUp,
    "arrow-left": IconArrowLeft,
    dashboard: IconLayoutDashboard,
    content: IconFolder, folder: IconFolder,
    publishing: IconRocket, rocket: IconRocket,
    templates: IconTemplate, palette: IconPalette,
    captions: IconPencil, pen: IconPencil, edit: IconPencil,
    assets: IconPhoto, image: IconPhoto, photo: IconPhoto, carousel: IconCarouselHorizontal,
    jobs: IconClockPlay, gear: IconSettings, cog: IconSettings,
    settings: IconSettings, sliders: IconAdjustmentsHorizontal, menu: IconMenu2,
    newspaper: IconNews, news: IconNews,
    siren: IconAlertTriangle, "alert-triangle": IconAlertTriangle, warning: IconAlertTriangle,
    columns: IconColumns2, split: IconColumns2,
    film: IconMovie, reel: IconMovie, video: IconVideo,
    shield: IconShield, "safe-zone": IconShield,
    coffee: IconCoffee, search: IconSearch,
    zap: IconBolt, lightning: IconBolt, sparkles: IconSparkles,
    sun: IconSun, moon: IconMoon,
    download: IconDownload, upload: IconUpload,
    play: IconPlayerPlayFilled, pause: IconPlayerPauseFilled,
    send: IconSend, "paper-plane": IconSend,
    copy: IconCopy, check: IconCheck, flag: IconFlag,
    instagram: IconBrandInstagram, facebook: IconBrandFacebook, tiktok: IconBrandTiktok, youtube: IconBrandYoutube,
    x: IconBrandX, twitter: IconBrandX,
    heart: IconHeart, like: IconHeart,
    message: IconMessageCircle, comment: IconMessageCircle,
    share: IconShare, music: IconMusic, audio: IconMusic, inbox: IconInbox,
    "check-circle": IconCircleCheck, "x-circle": IconCircleX,
    plus: IconPlus, minus: IconMinus, clock: IconClock, lock: IconLock, user: IconUser, users: IconUsers,
    eye: IconEye, "eye-off": IconEyeOff,
    "log-out": IconLogout, logout: IconLogout,
    trash: IconTrash, "trash-2": IconTrash, delete: IconTrash,
    refresh: IconRefresh, close: IconX, more: IconDots,
    "external-link": IconExternalLink, maximize: IconMaximize, info: IconInfoCircle,
    volume: IconVolume, "volume-off": IconVolumeOff, move: IconArrowsMove,
    activity: IconActivity,
    rss: IconRss, sources: IconRss,
    workspace: IconBuilding, workspaces: IconBuilding, selector: IconSelector,
    brand: IconIdBadge2, bank: IconBuildingBank, website: IconWorld, "add-template": IconLayoutGridAdd,
    "arrow-up": IconArrowUp, "arrow-down": IconArrowDown,
  };
</script>

<script lang="ts">
  export let name: string;
  export let size: number | string = 16;
  let className = "";
  export { className as class };

  $: component = ICONS[name] ?? IconPointFilled;
  $: if (import.meta.env.DEV && !ICONS[name]) console.warn(`[Icon] unknown icon name "${name}"`);
  $: px = typeof size === "number" ? size : parseFloat(String(size)) || 16;
</script>

<svelte:component this={component} size={px} stroke={2} class={className} aria-hidden="true" />
