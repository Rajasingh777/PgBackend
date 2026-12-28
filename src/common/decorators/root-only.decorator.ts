import { SetMetadata } from '@nestjs/common';

export const ROOT_ONLY_KEY = 'isRootOnly';
export const RootOnly = () => SetMetadata(ROOT_ONLY_KEY, true);
