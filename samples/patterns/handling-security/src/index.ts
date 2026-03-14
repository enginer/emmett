import { getApplication, startAPI } from '@event-driven-io/emmett-expressjs';
import { getOpossumEventStore } from '@event-driven-io/emmett-opossum';
import type { Application } from 'express';
import { backofficeApi } from './backoffice/api';

const storeName = process.env.OPOSSUM_STORE_NAME ?? 'emmett_backoffice';
const rootPath = process.env.OPOSSUM_ROOT_PATH;

const eventStore = await getOpossumEventStore({
  storeName,
  ...(rootPath !== undefined ? { rootPath } : {}),
});

const application: Application = getApplication({
  apis: [backofficeApi(eventStore, () => new Date())],
});

startAPI(application);
