/**
 * shadcn-svelte's look for plain form elements, for the editors that keep their native
 * <input>/<select>/<textarea> (the strings come from $lib/components/ui/input, textarea and
 * native-select). Buttons and badges use buttonVariants / badgeVariants from the ui components.
 */
const field = "border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 rounded-md border bg-background shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-3 aria-invalid:ring-3 disabled:cursor-not-allowed disabled:opacity-50";

export const ui = {
  input: `${field} h-9 w-full min-w-0 px-2.5 py-1 text-base md:text-sm placeholder:text-muted-foreground`,
  inputSm: `${field} h-8 w-full min-w-0 px-2 py-1 text-sm placeholder:text-muted-foreground`,
  textarea: `${field} flex min-h-16 w-full px-2.5 py-2 text-base md:text-sm placeholder:text-muted-foreground`,
  /** A native select with shadcn's chevron (a background image, see --ui-select-chevron in app.css). */
  select: `${field} h-9 w-full min-w-0 appearance-none bg-(image:--ui-select-chevron) bg-size-[1rem] bg-position-[right_0.625rem_center] bg-no-repeat py-1 pr-8 pl-2.5 text-sm dark:hover:bg-input/50`,
  selectSm: `${field} h-8 w-full min-w-0 appearance-none bg-(image:--ui-select-chevron) bg-size-[1rem] bg-position-[right_0.5rem_center] bg-no-repeat py-1 pr-7 pl-2 text-sm`,
  range: "ui-range h-5 w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
  color: "border-input h-9 w-11 shrink-0 cursor-pointer rounded-md border bg-transparent p-1",
  checkbox: "border-input size-4 shrink-0 cursor-pointer rounded-[4px] accent-primary disabled:cursor-not-allowed disabled:opacity-50",
  /** A native checkbox drawn as shadcn's Switch. */
  switch: "bg-input checked:bg-primary dark:bg-input/80 focus-visible:ring-ring/50 relative inline-flex h-[18.4px] w-8 shrink-0 cursor-pointer appearance-none rounded-full outline-none transition-colors focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 before:absolute before:top-[1.2px] before:left-[1.2px] before:size-4 before:rounded-full before:bg-background before:transition-transform checked:before:translate-x-[13.6px] dark:checked:before:bg-primary-foreground",
  label: "text-sm font-medium",
  hint: "text-muted-foreground text-xs font-normal",
  spinner: "inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent",
  spinnerSm: "inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent",
};
