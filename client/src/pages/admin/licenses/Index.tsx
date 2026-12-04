import AdminPageContainer from "components/Admin/AdminPageContainer";
import LicenseForm from "components/common/LicenseForm";
import Modal from "components/common/Modal";
import Table from "components/common/Table";
import React from "react";
import { Outlet, useNavigate } from "react-router-dom";
import api from "services/api";

export const Index: React.FC = () => {
  const navigate = useNavigate();
  const [results, setResults] = React.useState<License[]>([]);
  const [openModal, setOpenModal] = React.useState(false);

  const callback = React.useCallback(async () => {
    const { results } = await api.getMany<License>("licenses");
    setResults(results);
  }, []);

  React.useEffect(() => {
    callback();
  }, []);

  return (
    <AdminPageContainer>
      <h2>Licenses</h2>
      <LicenseForm callback={callback} />
      {results.length > 0 && (
        <Table>
          <thead>
            <tr>
              <th />
              <th>Short</th>
              <th>URL</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {results.map((license, index) => (
              <tr key={license.short}>
                <td>{index + 1}</td>

                <td>{license.short}</td>
                <td>{license.link}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {/* <LoadingButton /> */}
      <Modal
        open={openModal}
        onClose={() => {
          setOpenModal(false);
          navigate("/admin/content/track-groups");
        }}
      >
        <Outlet />
      </Modal>
    </AdminPageContainer>
  );
};

export default Index;
