-- Additive: saved brand kits (colours, fonts, logo, footer, category style). Seeds nothing;
-- the Brand kit page offers "Buat dari gaya Mokultur" to create the first kit.
CREATE TABLE IF NOT EXISTS `brand_kits` (
  `id` varchar(128) NOT NULL,
  `name` varchar(128) NOT NULL,
  `is_default` boolean NOT NULL DEFAULT false,
  `config` json NOT NULL,
  `created_by` varchar(128) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
);
