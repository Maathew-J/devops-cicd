import { DEMO_USERS } from '../data/mockUsers';
import { storageService } from './storageService';

const AUTH_KEY = 'current_user';
const REGISTERED_USERS_KEY = 'registered_users';

export const authService = {
  getAllUsers() {
    const customUsers = storageService.get(REGISTERED_USERS_KEY, []);
    return [...DEMO_USERS, ...customUsers];
  },

  getCurrentUser() {
    return storageService.get(AUTH_KEY, null);
  },

  login(email, password) {
    const users = this.getAllUsers();
    const match = users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password
    );
    if (!match) {
      throw new Error('Invalid email or password. Please check your credentials or create an account.');
    }
    const safeUser = { ...match };
    delete safeUser.password;
    storageService.set(AUTH_KEY, safeUser);
    return safeUser;
  },

  switchRole(role) {
    const current = this.getCurrentUser();
    if (!current) return null;
    const updated = { ...current, role };
    storageService.set(AUTH_KEY, updated);
    return updated;
  },

  register({ name, email, password, role }) {
    const users = this.getAllUsers();
    if (users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
      throw new Error('An account with this email already exists.');
    }
    const initials = name
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    const newUser = {
      id: `${role.slice(0, 3)}-${Date.now()}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      role,
      cohort: '',
      department: '',
      avatarInitials: initials || 'U',
      accountId: `SIM-${role.slice(0, 3).toUpperCase()}-${String(Date.now()).slice(-4)}`,
      timezone: '',
      currency: 'VUSD',
    };

    const customUsers = storageService.get(REGISTERED_USERS_KEY, []);
    storageService.set(REGISTERED_USERS_KEY, [...customUsers, newUser]);

    const safeUser = { ...newUser };
    delete safeUser.password;
    storageService.set(AUTH_KEY, safeUser);
    return safeUser;
  },

  logout() {
    storageService.remove(AUTH_KEY);
  },

  updateProfile(partial) {
    const current = this.getCurrentUser();
    if (!current) return null;
    const updated = { ...current, ...partial };
    storageService.set(AUTH_KEY, updated);
    return updated;
  },
};
