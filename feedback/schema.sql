CREATE TABLE responses (
  receipt TEXT PRIMARY KEY NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('useful', 'unclear', 'missing')),
  task TEXT NOT NULL CHECK (task IN ('sample', 'own')),
  submitted TEXT NOT NULL DEFAULT CURRENT_DATE
);
