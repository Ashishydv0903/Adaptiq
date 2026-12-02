import { useContext } from 'react';
import {
  QueryClient,
  QueryClientContext,
  useQuery,
  useMutation
} from '@tanstack/react-query';

const isTestEnv = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: isTestEnv ? 0 : 60 * 1000, // 1 minute stale-while-revalidate window in app; fresh per mount in tests
      gcTime: isTestEnv ? 0 : 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: isTestEnv ? false : 1
    },
    mutations: {
      retry: false
    }
  }
});

/**
 * Wrapper around TanStack Query useQuery that resolves the context QueryClient
 * if available, or falls back to the shared singleton queryClient (ensuring
 * isolated unit tests without <App /> wrapper continue functioning seamlessly).
 */
export function useSafeQuery(options) {
  const contextClient = useContext(QueryClientContext);
  const activeClient = contextClient || queryClient;
  return useQuery(
    {
      ...options,
      staleTime: isTestEnv && options.staleTime === undefined ? 0 : (options.staleTime ?? 60 * 1000),
      retry: options.retry !== undefined ? options.retry : (isTestEnv ? false : 1)
    },
    activeClient
  );
}

/**
 * Wrapper around TanStack Query useMutation with safe client resolution.
 */
export function useSafeMutation(options) {
  const contextClient = useContext(QueryClientContext);
  const activeClient = contextClient || queryClient;
  return useMutation(options, activeClient);
}

export default queryClient;
