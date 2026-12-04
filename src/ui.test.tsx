// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MacroTiles } from './ui';

afterEach(cleanup);

it('pokazuje nieznane wartości bez zamiany na zera', () => {
  render(<MacroTiles value={{ kcal: 0, protein: null, carbs: 22.25, fat: 4 }} />);
  expect(screen.getByText('Białko').parentElement).toHaveTextContent('—');
  expect(screen.getByText('Kalorie').parentElement).toHaveTextContent('0 kcal');
  expect(screen.getByText('Węglowodany').parentElement).toHaveTextContent('22,25 g');
});
