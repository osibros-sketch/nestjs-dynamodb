import { TtlEntity } from './ttl-entity.interface.js';

export interface HardDeletableEntity extends TtlEntity {
  expiryDate?: number;
}
