-- Registration procedures
-- Requires tables: activities, registrations, users

-- Helper allowed statuses
CREATE OR REPLACE FUNCTION public._is_valid_attendance(p text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT upper(coalesce(p,'')) IN ('PRESENT','ABSENT','LATE');
$$;

-- sp_register: upsert APPROVED with same validations as fn_register
CREATE OR REPLACE PROCEDURE public.sp_register(IN p_user_id int, IN p_activity_id int)
LANGUAGE plpgsql
AS $$
DECLARE
  v_act record;
  v_now timestamptz := now();
  v_today date := current_date;
  v_cap int;
  v_cnt int;
BEGIN
  SELECT * INTO v_act FROM public.activities WHERE id = p_activity_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy hoạt động' USING ERRCODE = 'P0001';
  END IF;

  IF upper(coalesce(v_act.status::text,'OPEN')) <> 'OPEN' THEN
    RAISE EXCEPTION 'Hoạt động không ở trạng thái mở đăng ký' USING ERRCODE = 'P0001';
  END IF;

  IF v_act.reg_start IS NOT NULL AND v_today < v_act.reg_start THEN
    RAISE EXCEPTION 'Chưa tới thời gian mở đăng ký' USING ERRCODE = 'P0001';
  END IF;
  IF v_act.reg_end IS NOT NULL AND v_today > v_act.reg_end THEN
    RAISE EXCEPTION 'Đã hết hạn đăng ký' USING ERRCODE = 'P0001';
  END IF;

  v_cap := v_act.capacity;
  IF v_cap IS NOT NULL THEN
    SELECT public.fn_count_approved(p_activity_id) INTO v_cnt;
    IF v_cnt >= v_cap THEN
      RAISE EXCEPTION 'Đã đủ số lượng, không thể đăng ký thêm' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.registrations(activity_id, user_id, status, registered_at)
  VALUES (p_activity_id, p_user_id, 'APPROVED', v_now)
  ON CONFLICT(activity_id, user_id)
  DO UPDATE SET status = 'APPROVED', registered_at = COALESCE(public.registrations.registered_at, excluded.registered_at);
END;
$$;

-- sp_unregister: set status CANCELED with time constraints
CREATE OR REPLACE PROCEDURE public.sp_unregister(IN p_user_id int, IN p_activity_id int)
LANGUAGE plpgsql
AS $$
DECLARE
  v_act record;
  v_now timestamptz := now();
  v_start timestamptz;
  v_end timestamptz;
  v_row registrations%ROWTYPE;
BEGIN
  SELECT * INTO v_act FROM public.activities WHERE id = p_activity_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy hoạt động' USING ERRCODE = 'P0001';
  END IF;

  v_start := v_act.start_time; v_end := v_act.end_time;
  IF (v_end IS NOT NULL AND v_now > v_end) THEN
    RAISE EXCEPTION 'Hoạt động đã kết thúc, không thể hủy đăng ký' USING ERRCODE = 'P0001';
  END IF;
  IF (v_start IS NOT NULL AND v_now >= v_start AND (v_end IS NULL OR v_now <= v_end)) THEN
    RAISE EXCEPTION 'Hoạt động đang diễn ra, không thể hủy đăng ký' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.registrations SET status = 'CANCELED'
  WHERE activity_id = p_activity_id AND user_id = p_user_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bạn chưa đăng ký hoạt động này' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- sp_update_registration_status
CREATE OR REPLACE PROCEDURE public.sp_update_registration_status(
  IN p_activity_id int,
  IN p_user_id int,
  IN p_status text
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_up text := upper(coalesce(p_status,''));
BEGIN
  IF v_up NOT IN ('PENDING','APPROVED','CANCELED') THEN
    RAISE EXCEPTION 'Trạng thái không hợp lệ' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.registrations SET status = v_up
  WHERE activity_id = p_activity_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đăng ký' USING ERRCODE = 'P0001'; END IF;
END;
$$;

-- sp_update_attendance
CREATE OR REPLACE PROCEDURE public.sp_update_attendance(
  IN p_activity_id int,
  IN p_user_id int,
  IN p_attendance_status text,
  IN p_checked_at timestamptz DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_act record;
  v_up text := upper(coalesce(p_attendance_status,''));
  v_checked timestamptz := coalesce(p_checked_at, now());
BEGIN
  IF NOT public._is_valid_attendance(v_up) THEN
    RAISE EXCEPTION 'Trạng thái điểm danh không hợp lệ' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_act FROM public.activities WHERE id = p_activity_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy hoạt động' USING ERRCODE = 'P0001'; END IF;
  IF v_act.start_time IS NOT NULL AND now() < v_act.start_time THEN
    RAISE EXCEPTION 'Chưa tới thời gian điểm danh' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.registrations
    SET attendance_status = v_up, checked_at = v_checked
  WHERE activity_id = p_activity_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đăng ký' USING ERRCODE = 'P0001'; END IF;
END;
$$;
