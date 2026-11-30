export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  active: boolean;
  permissions: string[];
};
