import { jest } from '@jest/globals';

// Modules natifs absents sous Jest : on les remplace par leurs doublures officielles.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
