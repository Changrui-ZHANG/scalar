import type { Settings } from '../entity/settings.entity.ts'

export interface SettingsRepository {
  /** Null tant qu'aucun admin n'a enregistré : les valeurs de l'environnement s'appliquent. */
  find(): Promise<Settings | null>
  save(settings: Settings): Promise<Settings>
}

export class InMemorySettingsRepository implements SettingsRepository {
  private settings: Settings | null = null

  async find(): Promise<Settings | null> {
    return this.settings
  }

  async save(settings: Settings): Promise<Settings> {
    this.settings = { ...settings }
    return this.settings
  }
}
