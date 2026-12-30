/**
 * KIRAPACK - StorageService
 * Centralized async storage facade wrapping localStorage (user state)
 * and IndexedDB (custom photocard blobs and compressed user avatar).
 *
 * All public methods are async so V2 Cloud migration does not require
 * changing callers in managers/.
 */

import {
  ITEM_TYPES,
  PLACEMENT_SURFACES,
  STORAGE_KEYS,
  UPLOAD_LIMITS
} from '../core/Constants.js';

const VALID_SURFACES = new Set(Object.values(PLACEMENT_SURFACES));

/**
 * Creates a fresh default player state matching DATA_CONTRACT.md.
 * @returns {object}
 */
function createDefaultUserState() {
  return {
    profile: {
      name: 'Kira Fan',
      avatarType: 'default',
      avatarId: 'avatar_01'
    },
    coins: 100,
    unlockedDecor: [],
    placedDecor: []
  };
}

/**
 * Safely parses a JSON string, falling back when missing or malformed.
 * @param {string|null|undefined} raw
 * @param {*} fallback
 * @returns {*}
 */
function safeParseJSON(raw, fallback) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return fallback;
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.warn('[StorageService] Failed to parse JSON from storage:', error);
    return fallback;
  }
}

/**
 * Normalizes a placed decor array to guarantee valid surfaces and finite coords.
 * @param {*} list
 * @returns {Array<{id: string, surface: string, position: {x: number, y: number, z: number}, rotationY: number}>}
 */
function normalizePlacedDecor(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string' && entry.id.trim() !== '')
    .map((entry) => {
      const surface = VALID_SURFACES.has(entry.surface)
        ? entry.surface
        : PLACEMENT_SURFACES.DESK;
      const pos = entry.position && typeof entry.position === 'object' ? entry.position : {};

      return {
        id: entry.id.trim(),
        surface,
        position: {
          x: Number.isFinite(pos.x) ? pos.x : 0,
          y: Number.isFinite(pos.y) ? pos.y : 0,
          z: Number.isFinite(pos.z) ? pos.z : 0
        },
        rotationY: Number.isFinite(entry.rotationY) ? entry.rotationY : 0
      };
    });
}

/**
 * Merges and sanitizes raw player state onto the default schema.
 * @param {*} rawState
 * @returns {object}
 */
function normalizeUserState(rawState) {
  const defaults = createDefaultUserState();
  if (!rawState || typeof rawState !== 'object') {
    return defaults;
  }

  const rawProfile = rawState.profile && typeof rawState.profile === 'object'
    ? rawState.profile
    : {};

  const name = typeof rawProfile.name === 'string' && rawProfile.name.trim() !== ''
    ? rawProfile.name.trim()
    : defaults.profile.name;

  const avatarType = rawProfile.avatarType === 'custom' || rawProfile.avatarType === 'default'
    ? rawProfile.avatarType
    : defaults.profile.avatarType;

  const avatarId = typeof rawProfile.avatarId === 'string' && rawProfile.avatarId.trim() !== ''
    ? rawProfile.avatarId.trim()
    : defaults.profile.avatarId;

  const coins = Number.isFinite(rawState.coins) && rawState.coins >= 0
    ? Math.floor(rawState.coins)
    : defaults.coins;

  const unlockedDecor = Array.isArray(rawState.unlockedDecor)
    ? Array.from(
        new Set(
          rawState.unlockedDecor
            .filter((id) => typeof id === 'string' && id.trim() !== '')
            .map((id) => id.trim())
        )
      )
    : [];

  return {
    profile: {
      name,
      avatarType,
      avatarId
    },
    coins,
    unlockedDecor,
    placedDecor: normalizePlacedDecor(rawState.placedDecor)
  };
}

export class StorageService {
  constructor() {
    this._dbPromise = null;
  }

  /**
   * Returns a fresh copy of the default player state.
   * @returns {Promise<object>}
   */
  async getDefaultUserState() {
    return createDefaultUserState();
  }

  // ---------------------------------------------------------------------------
  // LocalStorage — User State (STORAGE_KEYS.USER_STATE)
  // ---------------------------------------------------------------------------

  /**
   * Reads and normalizes user state from localStorage.
   * Always falls back safely to the default state on missing or corrupt JSON.
   * @returns {Promise<object>}
   */
  async getUserState() {
    const defaults = createDefaultUserState();
    const storage = globalThis.localStorage;
    if (!storage) {
      return defaults;
    }

    try {
      const raw = storage.getItem(STORAGE_KEYS.USER_STATE);
      const parsed = safeParseJSON(raw, defaults);
      return normalizeUserState(parsed);
    } catch (error) {
      console.warn('[StorageService] Failed to read user state:', error);
      return defaults;
    }
  }

  /**
   * Normalizes and persists the full user state to localStorage.
   * @param {object} state
   * @returns {Promise<object>} The normalized state that was persisted.
   */
  async saveUserState(state) {
    const normalized = normalizeUserState(state);
    const storage = globalThis.localStorage;
    if (!storage) {
      return normalized;
    }

    try {
      storage.setItem(STORAGE_KEYS.USER_STATE, JSON.stringify(normalized));
    } catch (error) {
      console.warn('[StorageService] Failed to save user state:', error);
    }

    return normalized;
  }

  /**
   * Merges a partial update into the current user state and saves it.
   * @param {object} [partialState={}]
   * @returns {Promise<object>}
   */
  async updateUserState(partialState = {}) {
    const current = await this.getUserState();
    const patch = partialState && typeof partialState === 'object' ? partialState : {};
    const merged = {
      ...current,
      ...patch,
      profile: {
        ...current.profile,
        ...(patch.profile && typeof patch.profile === 'object' ? patch.profile : {})
      }
    };
    return this.saveUserState(merged);
  }

  /**
   * Removes the persisted user state from localStorage.
   * @returns {Promise<boolean>}
   */
  async clearUserState() {
    const storage = globalThis.localStorage;
    if (!storage) {
      return true;
    }

    try {
      storage.removeItem(STORAGE_KEYS.USER_STATE);
    } catch (error) {
      console.warn('[StorageService] Failed to clear user state:', error);
    }

    return true;
  }

  // ---------------------------------------------------------------------------
  // IndexedDB — Connection & Transaction Helpers
  // ---------------------------------------------------------------------------

  /**
   * Opens (or reuses) the KiraPack IndexedDB database.
   * @returns {Promise<IDBDatabase>}
   */
  async _openDB() {
    if (this._dbPromise) {
      return this._dbPromise;
    }

    const idbFactory = globalThis.indexedDB;
    if (!idbFactory) {
      throw new Error('[StorageService] IndexedDB is not available in this environment.');
    }

    this._dbPromise = new Promise((resolve, reject) => {
      let request;
      try {
        request = idbFactory.open(STORAGE_KEYS.IDB_NAME, STORAGE_KEYS.IDB_VERSION);
      } catch (error) {
        this._dbPromise = null;
        reject(error);
        return;
      }

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORAGE_KEYS.STORE_CUSTOM_CARDS)) {
          db.createObjectStore(STORAGE_KEYS.STORE_CUSTOM_CARDS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORAGE_KEYS.STORE_USER_AVATAR)) {
          db.createObjectStore(STORAGE_KEYS.STORE_USER_AVATAR, { keyPath: 'id' });
        }
      };

      request.onsuccess = (event) => {
        const db = event.target.result;
        db.onclose = () => {
          this._dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          this._dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        this._dbPromise = null;
        reject(request.error || new Error('[StorageService] Failed to open IndexedDB.'));
      };

      request.onblocked = () => {
        console.warn('[StorageService] IndexedDB open request is blocked.');
      };
    });

    return this._dbPromise;
  }

  /**
   * Executes an operation inside a single-store IndexedDB transaction.
   * @param {string} storeName
   * @param {'readonly'|'readwrite'} mode
   * @param {(store: IDBObjectStore) => IDBRequest} executor
   * @returns {Promise<*>}
   */
  async _runTransaction(storeName, mode, executor) {
    const db = await this._openDB();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result;

      let request;
      try {
        request = executor(store);
      } catch (error) {
        reject(error);
        return;
      }

      if (request) {
        request.onsuccess = () => {
          result = request.result;
        };
        request.onerror = () => {
          reject(request.error || new Error(`[StorageService] IndexedDB request failed on ${storeName}.`));
        };
      }

      tx.oncomplete = () => {
        resolve(result);
      };

      tx.onerror = () => {
        reject(tx.error || new Error(`[StorageService] IndexedDB transaction failed on ${storeName}.`));
      };

      tx.onabort = () => {
        reject(tx.error || new Error(`[StorageService] IndexedDB transaction aborted on ${storeName}.`));
      };
    });
  }

  // ---------------------------------------------------------------------------
  // IndexedDB — Custom Photocards (STORAGE_KEYS.STORE_CUSTOM_CARDS)
  // ---------------------------------------------------------------------------

  /**
   * Saves a custom photocard record ({ id, name, frontBlob, backBlob, createdAt }).
   * Enforces UPLOAD_LIMITS.MAX_CUSTOM_CARDS when adding a new card ID.
   * @param {{id: string, name?: string, frontBlob: Blob, backBlob: Blob, createdAt?: number}} card
   * @returns {Promise<object>}
   */
  async saveCustomCard(card) {
    if (!card || typeof card.id !== 'string' || card.id.trim() === '') {
      throw new Error('[StorageService] Custom card requires a non-empty string id.');
    }
    if (!card.frontBlob || !card.backBlob) {
      throw new Error('[StorageService] Custom card requires both frontBlob and backBlob.');
    }

    const id = card.id.trim();
    const existing = await this.getAllCustomCards();
    const alreadyExists = existing.some((item) => item && item.id === id);

    if (!alreadyExists && existing.length >= UPLOAD_LIMITS.MAX_CUSTOM_CARDS) {
      throw new Error(
        `[StorageService] Custom card limit reached (${UPLOAD_LIMITS.MAX_CUSTOM_CARDS}).`
      );
    }

    const record = {
      id,
      name: typeof card.name === 'string' && card.name.trim() !== ''
        ? card.name.trim()
        : 'Custom Photocard',
      type: ITEM_TYPES.PHOTOCARD,
      frontBlob: card.frontBlob,
      backBlob: card.backBlob,
      createdAt: Number.isFinite(card.createdAt) ? card.createdAt : Date.now()
    };

    await this._runTransaction(
      STORAGE_KEYS.STORE_CUSTOM_CARDS,
      'readwrite',
      (store) => store.put(record)
    );

    return record;
  }

  /**
   * Retrieves a single custom photocard by ID.
   * @param {string} id
   * @returns {Promise<object|null>}
   */
  async getCustomCard(id) {
    if (typeof id !== 'string' || id.trim() === '') {
      return null;
    }

    const record = await this._runTransaction(
      STORAGE_KEYS.STORE_CUSTOM_CARDS,
      'readonly',
      (store) => store.get(id.trim())
    );

    return record || null;
  }

  /**
   * Retrieves all custom photocards sorted newest first.
   * @returns {Promise<Array<object>>}
   */
  async getAllCustomCards() {
    const records = await this._runTransaction(
      STORAGE_KEYS.STORE_CUSTOM_CARDS,
      'readonly',
      (store) => store.getAll()
    );

    if (!Array.isArray(records)) {
      return [];
    }

    return records.sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0));
  }

  /**
   * Deletes a single custom photocard by ID.
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async deleteCustomCard(id) {
    if (typeof id !== 'string' || id.trim() === '') {
      return false;
    }

    await this._runTransaction(
      STORAGE_KEYS.STORE_CUSTOM_CARDS,
      'readwrite',
      (store) => store.delete(id.trim())
    );

    return true;
  }

  /**
   * Clears all custom photocards from IndexedDB.
   * @returns {Promise<boolean>}
   */
  async clearCustomCards() {
    await this._runTransaction(
      STORAGE_KEYS.STORE_CUSTOM_CARDS,
      'readwrite',
      (store) => store.clear()
    );

    return true;
  }

  // ---------------------------------------------------------------------------
  // IndexedDB — User Avatar (STORAGE_KEYS.STORE_USER_AVATAR)
  // ---------------------------------------------------------------------------

  /**
   * Saves the compressed user avatar blob in IndexedDB.
   * @param {Blob} avatarBlob
   * @returns {Promise<{id: string, blob: Blob, updatedAt: number}>}
   */
  async saveUserAvatar(avatarBlob) {
    if (!avatarBlob) {
      throw new Error('[StorageService] Avatar blob is required.');
    }

    const record = {
      id: STORAGE_KEYS.STORE_USER_AVATAR,
      blob: avatarBlob,
      updatedAt: Date.now()
    };

    await this._runTransaction(
      STORAGE_KEYS.STORE_USER_AVATAR,
      'readwrite',
      (store) => store.put(record)
    );

    return record;
  }

  /**
   * Retrieves the stored user avatar blob, or null if none exists.
   * @returns {Promise<Blob|null>}
   */
  async getUserAvatar() {
    const record = await this._runTransaction(
      STORAGE_KEYS.STORE_USER_AVATAR,
      'readonly',
      (store) => store.get(STORAGE_KEYS.STORE_USER_AVATAR)
    );

    return record && record.blob ? record.blob : null;
  }

  /**
   * Deletes the stored user avatar blob from IndexedDB.
   * @returns {Promise<boolean>}
   */
  async deleteUserAvatar() {
    await this._runTransaction(
      STORAGE_KEYS.STORE_USER_AVATAR,
      'readwrite',
      (store) => store.delete(STORAGE_KEYS.STORE_USER_AVATAR)
    );

    return true;
  }

  // ---------------------------------------------------------------------------
  // Full Reset
  // ---------------------------------------------------------------------------

  /**
   * Clears both localStorage user state and IndexedDB stores (custom cards + avatar).
   * Returns a fresh default user state.
   * @returns {Promise<object>}
   */
  async resetAllData() {
    await this.clearUserState();

    if (globalThis.indexedDB) {
      try {
        await this.clearCustomCards();
      } catch (error) {
        console.warn('[StorageService] Failed to clear custom cards during reset:', error);
      }

      try {
        await this.deleteUserAvatar();
      } catch (error) {
        console.warn('[StorageService] Failed to clear user avatar during reset:', error);
      }
    }

    return createDefaultUserState();
  }
}

export const storageService = new StorageService();
export default storageService;
