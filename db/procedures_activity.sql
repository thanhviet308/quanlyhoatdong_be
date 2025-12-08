-- Activity procedures

-- sp_activity_update: NULL parameters keep old values
CREATE OR REPLACE PROCEDURE public.sp_activity_update(
  IN p_id int,
  IN p_title text DEFAULT NULL,
  IN p_description text DEFAULT NULL,
  IN p_location text DEFAULT NULL,
  IN p_start_time timestamptz DEFAULT NULL,
  IN p_end_time timestamptz DEFAULT NULL,
  IN p_reg_start date DEFAULT NULL,
  IN p_reg_end date DEFAULT NULL,
  IN p_capacity int DEFAULT NULL,
  IN p_status text DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.activities a
  SET title       = COALESCE(p_title, a.title),
      description = COALESCE(p_description, a.description),
      location    = COALESCE(p_location, a.location),
      start_time  = COALESCE(p_start_time, a.start_time),
      end_time    = COALESCE(p_end_time, a.end_time),
      reg_start   = COALESCE(p_reg_start, a.reg_start),
      reg_end     = COALESCE(p_reg_end, a.reg_end),
      capacity    = COALESCE(p_capacity, a.capacity),
  status      = COALESCE(CAST(UPPER(p_status) AS public.enum_activities_status), a.status)
  WHERE a.id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy hoạt động' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- sp_activity_delete
CREATE OR REPLACE PROCEDURE public.sp_activity_delete(IN p_id int)
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM public.activities WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy hoạt động' USING ERRCODE = 'P0001';
  END IF;
END;
$$;
