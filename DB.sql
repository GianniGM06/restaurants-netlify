-- Schema PostgreSQL pour le carnet gastronomique
-- Respecte les 3 formes normales (3FN)
-- Rejouable sans risque : ce script ne supprime jamais de table ni de donnée.

-- Types de cuisine
CREATE TABLE IF NOT EXISTS cuisine_types (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    emoji VARCHAR(10) DEFAULT '🍽️',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table principale des restaurants
CREATE TABLE IF NOT EXISTS restaurants (
    id BIGINT PRIMARY KEY, -- BIGINT pour supporter les timestamps JavaScript
    name VARCHAR(255) NOT NULL,
    cuisine_type_id INTEGER REFERENCES cuisine_types(id),
    location VARCHAR(255),
    address TEXT,
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    price_range VARCHAR(10) DEFAULT '€€',
    photo_url TEXT,
    google_maps_url TEXT,
    -- Galerie de photos [{url, comment}] : la première sert de couverture
    photos JSONB DEFAULT '[]'::jsonb,
    comment TEXT,
    status VARCHAR(20) CHECK (status IN ('tested', 'wishlist')) NOT NULL,
    reason TEXT, -- Pour wishlist uniquement
    favorites JSONB NOT NULL DEFAULT '[]'::jsonb, -- Coups de cœur, tested uniquement : ["nourriture", "lieu"]
    top_rank SMALLINT CHECK (top_rank BETWEEN 1 AND 5), -- Place dans le top 5, NULL sinon
    date_added DATE DEFAULT CURRENT_DATE,
    date_visited DATE, -- Pour tested uniquement
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Anciennes notes sur 5, remplacées par les coups de cœur en décembre 2026.
-- L'appli ne les lit et ne les modifie plus : la table reste comme archive.
CREATE TABLE IF NOT EXISTS ratings (
    id SERIAL PRIMARY KEY,
    restaurant_id BIGINT UNIQUE REFERENCES restaurants(id) ON DELETE CASCADE, -- BIGINT pour référencer restaurants
    plats DECIMAL(2,1) CHECK (plats >= 1 AND plats <= 5),
    vins DECIMAL(2,1) CHECK (vins >= 1 AND vins <= 5),
    accueil DECIMAL(2,1) CHECK (accueil >= 1 AND accueil <= 5),
    lieu DECIMAL(2,1) CHECK (lieu >= 1 AND lieu <= 5),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Bases créées avant l'ajout de ces colonnes
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS photos JSONB DEFAULT '[]'::jsonb;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS google_maps_url TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS favorites JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS top_rank SMALLINT CHECK (top_rank BETWEEN 1 AND 5);

-- Index pour les performances
CREATE INDEX IF NOT EXISTS idx_restaurants_status ON restaurants(status);
CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine_type ON restaurants(cuisine_type_id);
CREATE INDEX IF NOT EXISTS idx_restaurants_location ON restaurants(location);

-- Fonction pour mise à jour automatique du timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers pour mise à jour automatique
DROP TRIGGER IF EXISTS update_restaurants_updated_at ON restaurants;
CREATE TRIGGER update_restaurants_updated_at
    BEFORE UPDATE ON restaurants 
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

DROP TRIGGER IF EXISTS update_ratings_updated_at ON ratings;
CREATE TRIGGER update_ratings_updated_at
    BEFORE UPDATE ON ratings 
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- Types de cuisine de départ, seulement sur une base neuve : rejouer le script
-- ne doit pas ramener des types supprimés depuis
INSERT INTO cuisine_types (name, emoji)
SELECT name, emoji FROM (VALUES
    ('français', '🥖'),
    ('italien', '🍕'),
    ('asiatique', '🍜'),
    ('japonais', '🍣'),
    ('chinois', '🥡'),
    ('indien', '🍛'),
    ('mexicain', '🌮'),
    ('libanais', '🥙'),
    ('grec', '🫒'),
    ('thaï', '🌶️'),
    ('coréen', '🥢'),
    ('vietnamien', '🍲'),
    ('américain', '🍔'),
    ('méditerranéen', '🐟'),
    ('végétarien', '🥗'),
    ('brasserie', '🍺'),
    ('bistrot', '🍷'),
    ('gastronomique', '⭐'),
    ('fast-food', '🍟'),
    ('desserts', '🍰')
) AS depart (name, emoji)
WHERE NOT EXISTS (SELECT 1 FROM cuisine_types);

-- Vue de consultation, avec les anciennes notes. L'appli ne s'en sert pas.
CREATE OR REPLACE VIEW restaurants_full AS
SELECT 
    r.id,
    r.name,
    ct.name as cuisine_type,
    ct.emoji as cuisine_emoji,
    r.location,
    r.address,
    r.latitude,
    r.longitude,
    r.price_range,
    r.photo_url,
    r.google_maps_url,
    r.comment,
    r.status,
    r.reason,
    r.date_added,
    r.date_visited,
    rt.plats,
    rt.vins,
    rt.accueil,
    rt.lieu,
    CASE
        -- vins NULL = "vins non testés" : formule sans le critère vins
        WHEN rt.plats IS NOT NULL AND rt.vins IS NULL THEN
            ROUND((rt.plats * 2 + rt.accueil * 1.5 + rt.lieu * 1) / 4.5, 1)
        WHEN rt.plats IS NOT NULL THEN
            ROUND((rt.plats * 2 + rt.vins * 1.5 + rt.accueil * 1.5 + rt.lieu * 1) / 6.0, 1)
        ELSE NULL
    END as calculated_rating,
    r.created_at,
    r.updated_at
FROM restaurants r
LEFT JOIN cuisine_types ct ON r.cuisine_type_id = ct.id
LEFT JOIN ratings rt ON r.id = rt.restaurant_id
ORDER BY r.created_at DESC;
