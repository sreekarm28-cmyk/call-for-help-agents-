export const up = (pgm) => {
  pgm.sql(`ALTER TABLE service_requests
    ADD COLUMN address_latitude double precision,
    ADD COLUMN address_longitude double precision,
    ADD COLUMN pin_latitude double precision,
    ADD COLUMN pin_longitude double precision,
    ADD COLUMN location_source text,
    ADD COLUMN location_distance_metres double precision,
    ADD CONSTRAINT service_location_choice_valid CHECK (
      (location_source IS NULL AND address_latitude IS NULL AND address_longitude IS NULL
        AND pin_latitude IS NULL AND pin_longitude IS NULL AND location_distance_metres IS NULL)
      OR (location_source IS NOT NULL AND location_source IN ('pin', 'address')
        AND address_latitude IS NOT NULL AND address_latitude BETWEEN -90 AND 90
        AND address_longitude IS NOT NULL AND address_longitude BETWEEN -180 AND 180
        AND pin_latitude IS NOT NULL AND pin_latitude BETWEEN -90 AND 90
        AND pin_longitude IS NOT NULL AND pin_longitude BETWEEN -180 AND 180
        AND location_distance_metres IS NOT NULL AND location_distance_metres >= 0
        AND location_distance_metres <= 20016000
        AND latitude IS NOT NULL AND longitude IS NOT NULL
        AND ((location_source = 'pin' AND latitude = pin_latitude AND longitude = pin_longitude)
          OR (location_source = 'address' AND latitude = address_latitude AND longitude = address_longitude))))`);
};

export const down = (pgm) => {
  pgm.sql(`ALTER TABLE service_requests DROP CONSTRAINT service_location_choice_valid,
    DROP COLUMN address_latitude, DROP COLUMN address_longitude,
    DROP COLUMN pin_latitude, DROP COLUMN pin_longitude,
    DROP COLUMN location_source, DROP COLUMN location_distance_metres`);
};
