"""Testes da Central: python -m unittest teste_central"""
import tempfile
import unittest
from pathlib import Path

from central import Central, Erro
import equipe
import imagem_mcp


class TesteCentral(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.c = Central(Path(self.tmp.name))

    def tearDown(self):
        self.tmp.cleanup()

    def test_cria_e_atualiza_so_o_enviado(self):
        d = self.c.salvar("conteudos", {"titulo": "A", "cenas": [{"tempo": "0-3s", "fala": "oi", "lixo": 1}], "inventado": 1})
        self.assertEqual((d["etapa"], d["formato"]), ("ideia", "reels"))
        self.assertTrue(d["gravar"] and d["editar"] and d["postar"])
        self.assertEqual(d["cenas"], [{"tempo": "0-3s", "fala": "oi", "tela": "", "acao": ""}])
        self.assertNotIn("inventado", d)
        e = self.c.salvar("conteudos", {"id": d["id"], "data": "2026-12-28", "hora": "19:00"})
        self.assertEqual((e["titulo"], len(e["cenas"]), e["data"]), ("A", 1, "2026-12-28"))

    def test_recusa_invalidos(self):
        for ruim in ({"titulo": ""}, {"titulo": "x", "etapa": "voando"}, {"titulo": "x", "data": "28/12"}, {"titulo": "x", "hora": "25:00"}, {"titulo": "x", "canais": ["orkut"]}, {"titulo": "x", "id": "../../etc"}):
            with self.assertRaises(Erro):
                self.c.salvar("conteudos", ruim)
        with self.assertRaises(Erro):
            self.c.salvar("segredos", {"titulo": "x"})

    def test_link_perigoso_some(self):
        d = self.c.salvar("radar", {"titulo": "x", "url": "javascript:alert(1)"})
        self.assertEqual(d["url"], "")

    def test_apagar_e_restaurar(self):
        d = self.c.salvar("projetos", {"titulo": "Live"})
        self.c.apagar("projetos", d["id"])
        self.assertEqual(self.c.listar("projetos"), [])
        self.assertEqual(self.c.restaurar("projetos", d["id"])["titulo"], "Live")

    def test_analise_so_com_dois_ou_mais(self):
        for i, (h, v) in enumerate([("19:00", 100), ("19:30", 300), ("09:00", 999)]):
            self.c.salvar("conteudos", {"titulo": str(i), "etapa": "publicado", "hora": h, "resultados": {"views": v}})
        self.assertEqual(self.c.analise()["horas"], [{"nome": "19h", "posts": 2, "media": 200}])

    def test_perfil(self):
        self.c.salvar_marca({"nicho": "IA", "meta_semana": 99})
        self.assertEqual((self.c.marca()["nicho"], self.c.marca()["meta_semana"]), ("IA", 21))
        with self.assertRaises(Erro):
            self.c.salvar_marca({"meta_semana": "muitos"})

    def test_destino_da_imagem(self):
        antes, imagem_mcp.ROOT = imagem_mcp.ROOT, Path(self.tmp.name).resolve()
        try:
            p = imagem_mcp.destino("Marketing/Projeto/capa.jpg")
            p.write_bytes(b"x")
            self.assertEqual(imagem_mcp.destino("Projeto/capa.jpg").name, "capa-v2.jpg")
            for ruim in ("../fora/x.png", "/etc/x.png", "x.png", "Projeto/x.sh", "Meus arquivos/x.png", ".central/x.png"):
                with self.assertRaises(ValueError):
                    imagem_mcp.destino(ruim)
            with self.assertRaises(ValueError):
                imagem_mcp.referencia("../../etc/passwd")
        finally:
            imagem_mcp.ROOT = antes

    def test_equipe(self):
        self.assertIn("LIA", equipe.prompt("lia"))
        self.assertEqual(equipe.prompt("ninguem"), "")
        self.assertEqual(len(equipe.subagentes()), len(equipe.EQUIPE))


if __name__ == "__main__":
    unittest.main()
