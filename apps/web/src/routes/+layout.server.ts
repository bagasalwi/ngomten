import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals }) => {
  return {
    user: (locals as any).user
      ? {
          id: (locals as any).user.id,
          username: (locals as any).user.username,
          name: (locals as any).user.name,
          email: (locals as any).user.email,
          role: (locals as any).user.role,
        }
      : null,
  };
};
