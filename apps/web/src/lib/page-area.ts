import { getContext, setContext } from "svelte";
import type { NavArea } from "./navigation";

/** The layout tells a page's header that the area's title and tabs already stand above it. */
const KEY = Symbol("page-area");
export const providePageArea = (read: () => NavArea | null) => setContext(KEY, read);
export const usePageArea = () => getContext<(() => NavArea | null) | undefined>(KEY) ?? (() => null);
