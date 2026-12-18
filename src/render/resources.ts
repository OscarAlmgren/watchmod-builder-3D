/**
 * Reference-counted GPU resources. Identical geometries, materials and textures are shared, and
 * each is disposed as soon as the last part using it is removed.
 */
interface Disposable {
  dispose(): void;
}

const pool = new Map<string, { item: Disposable; refs: number }>();

export class Scope {
  private keys: string[] = [];

  get<T extends Disposable>(key: string, make: () => T): T {
    let held = pool.get(key);
    if (!held) pool.set(key, (held = { item: make(), refs: 0 }));
    held.refs++;
    this.keys.push(key);
    return held.item as T;
  }

  dispose(): void {
    for (const key of this.keys) {
      const held = pool.get(key)!;
      if (--held.refs > 0) continue;
      held.item.dispose();
      pool.delete(key);
    }
    this.keys = [];
  }
}
