import { queryOptions } from '@tanstack/react-query';
import { getProductLibrary } from './product-library.functions';

// Shares the existing protected-cache prefix so sign-out and access denial clear it.
export const productLibraryQuery = queryOptions({
  queryKey: ['staff-inventory', 'product-library'],
  queryFn: () => getProductLibrary(),
});